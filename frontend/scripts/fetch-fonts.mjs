// Puts the Clash Display font in app/fonts/ before `next dev` and `next build`.
//
// The font is free to use on our own site, but its licence (app/fonts/ClashDisplay-LICENSE.txt,
// section 02) forbids making the file available through a repository or any other public place.
// So it is not in git: each machine gets its own copy from Fontshare, the official source, and
// the copy must match the SHA-256 below, so a changed or tampered download stops the build.
//
// If Fontshare publishes a new version, check it, then update SHA256 here.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateRawSync } from "node:zlib";

const URL = "https://api.fontshare.com/v2/fonts/download/clash-display";
const ENTRY = "Fonts/WEB/fonts/ClashDisplay-Variable.woff2";
const SHA256 = "dbe4b338d40d727ba0f342228d3c53d5429995264cf031fd975f6265a57da662";
const target = join(dirname(fileURLToPath(import.meta.url)), "..", "app", "fonts", "ClashDisplay-Variable.woff2");

const sha256 = (data) => createHash("sha256").update(data).digest("hex");

/** One file out of a zip archive (stored or deflated), found by the end of its path. */
function unzipEntry(zip, suffix) {
  // The end-of-central-directory record is in the last 64 KiB + 22 bytes.
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("the download is not a zip archive");
  const count = zip.readUInt16LE(eocd + 10);
  let p = zip.readUInt32LE(eocd + 16);
  for (let n = 0; n < count; n++) {
    if (zip.readUInt32LE(p) !== 0x02014b50) throw new Error("the zip archive is damaged");
    const method = zip.readUInt16LE(p + 10);
    const size = zip.readUInt32LE(p + 20);
    const nameLength = zip.readUInt16LE(p + 28);
    const extraLength = zip.readUInt16LE(p + 30);
    const commentLength = zip.readUInt16LE(p + 32);
    const local = zip.readUInt32LE(p + 42);
    const name = zip.toString("utf8", p + 46, p + 46 + nameLength);
    if (name.endsWith(suffix)) {
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const data = zip.subarray(start, start + size);
      if (method === 0) return data;
      if (method === 8) return inflateRawSync(data);
      throw new Error(`unsupported zip compression method ${method}`);
    }
    p += 46 + nameLength + extraLength + commentLength;
  }
  throw new Error(`${suffix} is not in the download`);
}

if (existsSync(target) && sha256(readFileSync(target)) === SHA256) process.exit(0);

try {
  const res = await fetch(URL, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`Fontshare answered ${res.status}`);
  const font = unzipEntry(Buffer.from(await res.arrayBuffer()), ENTRY);
  if (sha256(font) !== SHA256) {
    throw new Error("the downloaded font differs from the expected one (a new version?); check it, then update SHA256 in scripts/fetch-fonts.mjs");
  }
  writeFileSync(target, font);
  console.log("fetch-fonts: Clash Display downloaded from Fontshare");
} catch (err) {
  console.error(`fetch-fonts: could not get the Clash Display font: ${err instanceof Error ? err.message : err}`);
  console.error(`fetch-fonts: download it yourself from https://www.fontshare.com/fonts/clash-display and put ${ENTRY.split("/").pop()} in app/fonts/`);
  process.exit(1);
}
