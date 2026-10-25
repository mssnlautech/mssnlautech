// Rules for MSSN Press posts, shared by lib/content/press.ts (at render and build time), the
// build-time check (scripts/check-press-content.mjs) and the tests (test/press-checks.test.mjs).
// Plain JavaScript so the build script and `node --test` can import it without a compile step.

/** The only host an "originally published at" link may point to. */
export const ORIGINAL_HOST = "mssnlautech.substack.com";

/**
 * Throws unless `value` is undefined or an https URL on ORIGINAL_HOST with no credentials or port.
 * @param {unknown} value
 * @returns {string | undefined}
 */
export function validateOriginalUrl(value) {
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new Error("originalUrl must be a string");
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`originalUrl is not a valid URL: ${value}`);
  }
  if (url.protocol !== "https:") throw new Error(`originalUrl must use https: ${value}`);
  if (url.hostname !== ORIGINAL_HOST) throw new Error(`originalUrl must be on ${ORIGINAL_HOST}: ${value}`);
  if (url.username || url.password || url.port) throw new Error(`originalUrl must not carry credentials or a port: ${value}`);
  return url.href;
}

/**
 * Problems in a post's MDX source that must never reach the site: raw script and iframe tags,
 * inline event handler attributes (HTML `onclick=` or JSX `onClick=`), javascript: links, and any
 * image that is not a local file under public/ (remote, protocol-relative or data: URLs).
 * `fileExists` is called with each local image path ("/press/x.jpg") to confirm the file is there.
 * @param {string} source
 * @param {(publicPath: string) => boolean} [fileExists]
 * @returns {string[]}
 */
export function findUnsafeContent(source, fileExists) {
  const problems = [];
  const lines = source.split("\n");
  const report = (index, message) => problems.push(`line ${index + 1}: ${message}`);

  lines.forEach((line, i) => {
    if (/<\s*script\b/i.test(line)) report(i, "raw <script> tag");
    if (/<\s*iframe\b/i.test(line)) report(i, "raw <iframe> tag");
    // An attribute named on<something>= inside a tag: HTML (onclick=) and JSX (onClick=) alike.
    if (/<[^>]*\son[a-z]+\s*=/i.test(line)) report(i, "inline event handler attribute");
    if (/(?:href|src)\s*[=:]\s*["'{]?\s*javascript:/i.test(line) || /\]\(\s*javascript:/i.test(line)) report(i, "javascript: URL");
  });

  // Image sources: markdown ![alt](src), <img src=...>, srcSet, and `src: "..."` in the metadata.
  const sources = [];
  for (const m of source.matchAll(/!\[[^\]]*\]\(\s*<?([^)\s>]+)/g)) sources.push(m[1]);
  for (const m of source.matchAll(/<img\b[^>]*?\bsrc\s*=\s*(?:\{\s*)?["'`]([^"'`]+)["'`]/gi)) sources.push(m[1]);
  for (const m of source.matchAll(/\bsrcset\s*=\s*(?:\{\s*)?["'`]([^"'`]+)["'`]/gi)) sources.push(...m[1].split(",").map((s) => s.trim().split(/\s+/)[0]));
  for (const m of source.matchAll(/\bsrc\s*:\s*["'`]([^"'`]+)["'`]/g)) sources.push(m[1]);
  for (const src of sources) {
    if (!src.startsWith("/") || src.startsWith("//")) {
      problems.push(`image is not a local file under public/: ${src}`);
    } else if (src.includes("..")) {
      problems.push(`image path must not contain "..": ${src}`);
    } else if (fileExists && !fileExists(src)) {
      problems.push(`image file not found under public/: ${src}`);
    }
  }
  return problems;
}

/**
 * The originalUrl string literal in a post's `export const metadata`, if any.
 * @param {string} source
 * @returns {string | undefined}
 */
export function originalUrlIn(source) {
  return /\boriginalUrl\s*:\s*["'`]([^"'`]*)["'`]/.exec(source)?.[1];
}
