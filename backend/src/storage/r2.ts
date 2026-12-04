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
}

export type R2Options = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  fetchImpl?: typeof fetch;
};

const TIMEOUT_MS = 8_000;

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

    async remove(key) {
      const signed = await client.sign(new Request(objectUrl(key), { method: "DELETE" }));
      const res = await doFetch(signed, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      await res.body?.cancel().catch(() => undefined);
      if (!res.ok && res.status !== 404) throw new Error(`object storage returned ${res.status}`);
    },
  };
}
