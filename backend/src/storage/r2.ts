import { createHash } from "node:crypto";
import { AwsClient } from "aws4fetch";

/**
 * The few object-storage operations the API needs. The browser uploads straight to the bucket with
 * a short-lived signed URL, so file bytes never pass through this server.
 */
export interface ObjectStore {
  /** A URL the browser can PUT the file to. The upload must send exactly this Content-Type. */
  presignUpload(key: string, opts: { contentType: string; expiresInSec: number }): Promise<string>;
  /** A URL that downloads the object under `filename`. */
  presignDownload(key: string, opts: { filename: string; expiresInSec: number }): Promise<string>;
  /** The stored object's size, or null if nothing has been uploaded to the key. */
  head(key: string): Promise<{ sizeBytes: number } | null>;
  remove(key: string): Promise<void>;
  /**
   * Reads the object once, streaming: its size, SHA-256 and first `headBytes` bytes. null if
   * nothing is stored under the key. Throws if it is larger than `maxBytes`.
   */
  inspect(key: string, opts: { headBytes: number; maxBytes: number }): Promise<ObjectInspection | null>;
}

export type ObjectInspection = { sizeBytes: number; sha256: string; head: Uint8Array };

/** Hashes a byte stream and keeps its first bytes, refusing more than maxBytes. */
export async function inspectStream(body: ReadableStream<Uint8Array>, { headBytes, maxBytes }: { headBytes: number; maxBytes: number }): Promise<ObjectInspection> {
  const hash = createHash("sha256");
  const head = new Uint8Array(headBytes);
  let size = 0;
  const reader = body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (size < headBytes) head.set(value.subarray(0, headBytes - size), size);
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new Error("object is larger than allowed");
    }
    hash.update(value);
  }
  return { sizeBytes: size, sha256: hash.digest("hex"), head: head.subarray(0, Math.min(size, headBytes)) };
}

export type R2Options = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  fetchImpl?: typeof fetch;
};

const TIMEOUT_MS = 8_000;
/** Reading a whole file (inspect) takes longer than a HEAD or DELETE. */
const READ_TIMEOUT_MS = 60_000;

/** Each path segment encoded, slashes kept. */
const encodeKey = (key: string) => key.split("/").map(encodeURIComponent).join("/");

/** Cloudflare R2 through its S3-compatible API (SigV4, region "auto"). */
export function createR2Store(opts: R2Options): ObjectStore {
  const client = new AwsClient({ accessKeyId: opts.accessKeyId, secretAccessKey: opts.secretAccessKey, service: "s3", region: "auto" });
  const doFetch = opts.fetchImpl ?? fetch;
  const objectUrl = (key: string) => new URL(`https://${opts.accountId}.r2.cloudflarestorage.com/${encodeURIComponent(opts.bucket)}/${encodeKey(key)}`);

  return {
    async presignUpload(key, { contentType, expiresInSec }) {
      const url = objectUrl(key);
      url.searchParams.set("X-Amz-Expires", String(expiresInSec));
      // allHeaders: Content-Type is part of the signature, so the URL cannot be used to store another type.
      const signed = await client.sign(new Request(url, { method: "PUT", headers: { "content-type": contentType } }), {
        aws: { signQuery: true, allHeaders: true },
      });
      return signed.url;
    },

    async presignDownload(key, { filename, expiresInSec }) {
      const url = objectUrl(key);
      url.searchParams.set("X-Amz-Expires", String(expiresInSec));
      const safe = filename.replace(/[^\w.() -]+/g, "_");
      url.searchParams.set("response-content-disposition", `attachment; filename="${safe}"`);
      const signed = await client.sign(new Request(url, { method: "GET" }), { aws: { signQuery: true } });
      return signed.url;
    },

    async head(key) {
      const signed = await client.sign(new Request(objectUrl(key), { method: "HEAD" }));
      const res = await doFetch(signed, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`object storage returned ${res.status}`);
      const size = Number(res.headers.get("content-length"));
      if (!Number.isSafeInteger(size) || size < 0) throw new Error("object storage sent no size");
      return { sizeBytes: size };
    },

    async inspect(key, opts) {
      const signed = await client.sign(new Request(objectUrl(key), { method: "GET" }));
      const res = await doFetch(signed, { signal: AbortSignal.timeout(READ_TIMEOUT_MS) });
      if (res.status === 404) {
        await res.body?.cancel().catch(() => undefined);
        return null;
      }
      if (!res.ok || !res.body) {
        await res.body?.cancel().catch(() => undefined);
        throw new Error(`object storage returned ${res.status}`);
      }
      return inspectStream(res.body, opts);
    },

    async remove(key) {
      const signed = await client.sign(new Request(objectUrl(key), { method: "DELETE" }));
      const res = await doFetch(signed, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      await res.body?.cancel().catch(() => undefined);
      if (!res.ok && res.status !== 404) throw new Error(`object storage returned ${res.status}`);
    },
  };
}
