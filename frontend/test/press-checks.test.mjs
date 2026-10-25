import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { findUnsafeContent, originalUrlIn, validateOriginalUrl } from "../lib/content/press-checks.mjs";

describe("validateOriginalUrl", () => {
  it("accepts https links on mssnlautech.substack.com, and no link at all", () => {
    assert.equal(validateOriginalUrl("https://mssnlautech.substack.com/p/the-failing-standard"), "https://mssnlautech.substack.com/p/the-failing-standard");
    assert.equal(validateOriginalUrl(undefined), undefined);
  });

  it("refuses other schemes, hosts, look-alikes, credentials, ports and junk", () => {
    for (const bad of [
      "http://mssnlautech.substack.com/p/x",
      "javascript:alert(1)",
      "https://substack.com/p/x",
      "https://evil.example/p/x",
      "https://mssnlautech.substack.com.evil.example/p/x",
      "https://evilmssnlautech.substack.com/p/x",
      "https://user:pass@mssnlautech.substack.com/p/x",
      "https://mssnlautech.substack.com:8443/p/x",
      "//mssnlautech.substack.com/p/x",
      "not a url",
      "",
      42,
      null,
    ]) {
      assert.throws(() => validateOriginalUrl(bad), undefined, String(bad));
    }
  });

  it("reads the URL out of a post's metadata", () => {
    assert.equal(originalUrlIn('export const metadata = {\n  originalUrl: "https://mssnlautech.substack.com/p/a",\n};'), "https://mssnlautech.substack.com/p/a");
    assert.equal(originalUrlIn("export const metadata = { title: 'x' };"), undefined);
  });
});

describe("findUnsafeContent", () => {
  const clean = "## A heading\n\nA paragraph with a [link](/events) and a footnote<sup><a href=\"#ref-1\">¹</a></sup>.\n";

  it("passes ordinary prose, headings, links and footnotes", () => {
    assert.deepEqual(findUnsafeContent(clean), []);
  });

  it("flags raw script and iframe tags, in any case and spacing", () => {
    assert.equal(findUnsafeContent("<script>alert(1)</script>").length, 1);
    assert.equal(findUnsafeContent("< SCRIPT src=x>").length, 1);
    assert.equal(findUnsafeContent('<iframe src="https://evil.example"></iframe>').length, 1);
  });

  it("flags inline event handlers, HTML and JSX alike", () => {
    for (const bad of ['<img src="/a.png" onerror="alert(1)" />', '<a href="#" onclick="x()">x</a>', "<div onClick={() => x()}>x</div>", '<p ONMOUSEOVER="x">'])
      assert.ok(findUnsafeContent(bad).some((p) => p.includes("event handler")), bad);
  });

  it("flags javascript: links", () => {
    assert.ok(findUnsafeContent("[x](javascript:alert(1))").length > 0);
    assert.ok(findUnsafeContent('<a href="javascript:alert(1)">x</a>').length > 0);
  });

  it("refuses remote, protocol-relative, data: and traversal image URLs", () => {
    for (const bad of [
      "![x](https://evil.example/a.png)",
      "![x](//evil.example/a.png)",
      '<img src="http://evil.example/a.png" alt="" />',
      "<img src={'https://evil.example/a.png'} alt='' />",
      '<img srcSet="/a.png 1x, https://evil.example/b.png 2x" alt="" />',
      "![x](data:image/png;base64,AAAA)",
      "export const metadata = { image: { src: \"https://evil.example/a.png\", alt: \"\" } };",
      "![x](/../secrets.png)",
    ])
      assert.ok(findUnsafeContent(bad).some((p) => p.includes("image")), bad);
  });

  it("accepts local images only when the file exists under public/", () => {
    const exists = (p) => p === "/press/photo.jpg";
    assert.deepEqual(findUnsafeContent("![x](/press/photo.jpg)", exists), []);
    assert.equal(findUnsafeContent("![x](/press/missing.jpg)", exists).length, 1);
  });
});

describe("the real posts", () => {
  it("every post in content/press passes the build-time check", () => {
    const dir = path.resolve("content/press");
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".mdx"));
    assert.ok(files.length > 0);
    for (const file of files) {
      const source = fs.readFileSync(path.join(dir, file), "utf8");
      assert.deepEqual(findUnsafeContent(source, (p) => fs.existsSync(path.resolve("public", "." + p))), [], file);
      validateOriginalUrl(originalUrlIn(source));
    }
  });
});
