// Build-time check for MSSN Press posts (run by `npm run build`, before `next build`). Fails the
// build if any post in content/press has raw <script> or <iframe>, an inline event handler, a
// javascript: link, an image that isn't a local file under public/, or a bad originalUrl.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findUnsafeContent, originalUrlIn, validateOriginalUrl } from "../lib/content/press-checks.mjs";

// fileURLToPath, not URL.pathname: the latter gives "/C:/..." on Windows, which breaks path.join.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pressDir = path.join(root, "content", "press");
const publicDir = path.join(root, "public");
const fileExists = (publicPath) => fs.existsSync(path.join(publicDir, publicPath));

let failed = false;
for (const file of fs.readdirSync(pressDir).filter((f) => f.endsWith(".mdx")).sort()) {
  const source = fs.readFileSync(path.join(pressDir, file), "utf8");
  const problems = findUnsafeContent(source, fileExists);
  try {
    validateOriginalUrl(originalUrlIn(source));
  } catch (err) {
    problems.push(err instanceof Error ? err.message : String(err));
  }
  for (const problem of problems) {
    console.error(`content/press/${file}: ${problem}`);
    failed = true;
  }
}
if (failed) {
  console.error("MSSN Press content check failed.");
  process.exit(1);
}
console.log("MSSN Press content check passed.");
