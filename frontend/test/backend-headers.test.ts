import { describe, expect, it } from "vitest";
import { PATHNAME_HEADER, PROXY_SECRET_HEADER, backendBaseUrl, backendRequestHeaders, clientAddress } from "@/lib/backend-headers";

const SECRET = "test-proxy-secret-0123456789abcdef0123";

describe("backendRequestHeaders", () => {
  it("replaces a client-sent proxy secret with ours", () => {
    const out = backendRequestHeaders(new Headers({ [PROXY_SECRET_HEADER]: "forged" }), SECRET);
    expect(out.get(PROXY_SECRET_HEADER)).toBe(SECRET);
  });

  it("removes a client-sent secret even when we have none", () => {
    const out = backendRequestHeaders(new Headers({ [PROXY_SECRET_HEADER]: "forged" }), undefined);
    expect(out.has(PROXY_SECRET_HEADER)).toBe(false);
  });

  it("sends exactly one forwarded address, Vercel's x-real-ip, whatever the client wrote", () => {
    const out = backendRequestHeaders(new Headers({ "x-real-ip": "203.0.113.9", "x-forwarded-for": "6.6.6.6, 7.7.7.7" }), SECRET);
    expect(out.get("x-forwarded-for")).toBe("203.0.113.9");
    expect(out.has("x-real-ip")).toBe(false);
  });

  it("never believes a client-sent X-Forwarded-For outside development", () => {
    const out = backendRequestHeaders(new Headers({ "x-forwarded-for": "6.6.6.6" }), SECRET);
    expect(out.has("x-forwarded-for")).toBe(false);
    const dev = backendRequestHeaders(new Headers({ "x-forwarded-for": "6.6.6.6, 7.7.7.7" }), SECRET, { development: true });
    expect(dev.get("x-forwarded-for")).toBe("6.6.6.6");
  });

  it("keeps Cookie, Origin and Content-Type as they are", () => {
    const incoming = new Headers({ cookie: "mssn_session=abc; other=1", origin: "https://mssnlautech.org", "content-type": "application/json" });
    const out = backendRequestHeaders(incoming, SECRET);
    expect(out.get("cookie")).toBe("mssn_session=abc; other=1");
    expect(out.get("origin")).toBe("https://mssnlautech.org");
    expect(out.get("content-type")).toBe("application/json");
  });

  it("does not pass the internal pathname header on to the backend", () => {
    expect(backendRequestHeaders(new Headers({ [PATHNAME_HEADER]: "/portal" }), SECRET).has(PATHNAME_HEADER)).toBe(false);
  });

  it("does not modify the incoming headers", () => {
    const incoming = new Headers({ [PROXY_SECRET_HEADER]: "forged", "x-real-ip": "203.0.113.9" });
    backendRequestHeaders(incoming, SECRET);
    expect(incoming.get(PROXY_SECRET_HEADER)).toBe("forged");
  });
});

describe("clientAddress", () => {
  it("trims, and ignores empty values", () => {
    expect(clientAddress(new Headers({ "x-real-ip": " 203.0.113.9 " }))).toBe("203.0.113.9");
    expect(clientAddress(new Headers({ "x-real-ip": "" }))).toBeUndefined();
    expect(clientAddress(new Headers({ "x-forwarded-for": " , 1.2.3.4" }), { development: true })).toBeUndefined();
  });
});

describe("backendBaseUrl", () => {
  it("accepts absolute http(s) URLs only", () => {
    expect(backendBaseUrl("https://api.example.onrender.com")?.origin).toBe("https://api.example.onrender.com");
    expect(backendBaseUrl("http://localhost:10000")?.origin).toBe("http://localhost:10000");
    for (const bad of [undefined, "", "localhost:10000", "ftp://x.example", "not a url"]) expect(backendBaseUrl(bad), String(bad)).toBeNull();
  });
});
