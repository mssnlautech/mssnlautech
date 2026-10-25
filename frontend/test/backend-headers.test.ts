import { describe, expect, it } from "vitest";
import {
  CLIENT_IP_HEADER,
  PATHNAME_HEADER,
  PROXY_SECRET_HEADER,
  backendBaseUrl,
  backendRequestHeaders,
  clientAddress,
  isIpAddress,
  lastForwardedFor,
} from "@/lib/backend-headers";

const SECRET = "test-proxy-secret-0123456789abcdef0123";
const REAL = "197.211.57.95";

describe("lastForwardedFor (what proxy.ts sees on Netlify)", () => {
  it("takes the last entry, which Netlify appends, and ignores forged entries to its left", () => {
    expect(lastForwardedFor(`6.6.6.6, 7.7.7.7, ${REAL}`)).toBe(REAL);
    expect(lastForwardedFor(`127.0.0.1, 10.0.0.1, ${REAL}`)).toBe(REAL);
  });

  it("accepts a single entry", () => {
    expect(lastForwardedFor(REAL)).toBe(REAL);
  });

  it("accepts IPv6, compressed, full and with an IPv4 tail", () => {
    expect(lastForwardedFor("6.6.6.6, 2001:db8::1")).toBe("2001:db8::1");
    expect(lastForwardedFor("2001:0db8:0000:0000:0000:ff00:0042:8329")).toBe("2001:0db8:0000:0000:0000:ff00:0042:8329");
    expect(lastForwardedFor("::ffff:192.0.2.1")).toBe("::ffff:192.0.2.1");
    expect(lastForwardedFor("::1")).toBe("::1");
  });

  it("trims whitespace around the entry", () => {
    expect(lastForwardedFor(`6.6.6.6 ,   ${REAL}   `)).toBe(REAL);
    expect(lastForwardedFor(`\t${REAL}\t`)).toBe(REAL);
  });

  it("is undefined for an empty or missing header", () => {
    for (const v of [undefined, null, "", " ", ",", "6.6.6.6,", "6.6.6.6, "]) expect(lastForwardedFor(v), JSON.stringify(v)).toBeUndefined();
  });

  it("is undefined when the last entry is garbage, never falling back to an earlier one", () => {
    for (const v of [
      "6.6.6.6, not-an-ip",
      "6.6.6.6, unknown",
      "6.6.6.6, 999.1.1.1",
      "6.6.6.6, 1.2.3",
      "6.6.6.6, 01.2.3.4",
      "6.6.6.6, 1.2.3.4:443",
      "6.6.6.6, [2001:db8::1]",
      "6.6.6.6, fe80::1%eth0",
      "6.6.6.6, 2001:db8:::1",
      "6.6.6.6, 1::2::3",
      "6.6.6.6, 1:2:3:4:5:6:7:8:9",
      "6.6.6.6, 1.2.3.4::",
      "6.6.6.6, <script>",
      "6.6.6.6, 1.2.3.4 5.6.7.8",
    ])
      expect(lastForwardedFor(v), v).toBeUndefined();
  });

  it("refuses oversized values outright", () => {
    expect(lastForwardedFor(`${"6.6.6.6, ".repeat(300)}${REAL}`)).toBeUndefined();
    expect(lastForwardedFor(`6.6.6.6, ${"a".repeat(100)}`)).toBeUndefined();
  });

  it("only forged-looking values: still the last well-formed one, which on Netlify is the real one", () => {
    // Whatever the left entries claim, they are never chosen.
    expect(lastForwardedFor("10.0.0.1, 192.168.0.1, 127.0.0.1")).toBe("127.0.0.1");
    expect(lastForwardedFor("8.8.8.8, 8.8.4.4")).toBe("8.8.4.4");
  });
});

describe("isIpAddress", () => {
  it("is strict about IPv4", () => {
    for (const ok of ["0.0.0.0", "1.2.3.4", "255.255.255.255", "10.0.0.1"]) expect(isIpAddress(ok), ok).toBe(true);
    for (const bad of ["256.1.1.1", "1.2.3.4.5", "1.2.3", "1.02.3.4", "1.2.3.-1", " 1.2.3.4", "1.2.3.4\n"]) expect(isIpAddress(bad), bad).toBe(false);
  });

  it("is strict about IPv6", () => {
    for (const ok of ["::", "::1", "1::", "fe80::abcd", "2001:DB8::1", "1:2:3:4:5:6:7:8", "1:2:3:4:5:6::", "1:2:3:4:5:6:1.2.3.4"]) expect(isIpAddress(ok), ok).toBe(true);
    for (const bad of [":", ":1", "1:", "12345::", "g::1", "1:2:3:4:5:6:7:8::", "1:2:3:4:5:6:7:1.2.3.4", "::1.2.3", "1.2.3.4::1"]) expect(isIpAddress(bad), bad).toBe(false);
  });
});

describe("clientAddress (server code reads only the header proxy.ts set)", () => {
  it("returns the derived address", () => {
    expect(clientAddress(new Headers({ [CLIENT_IP_HEADER]: REAL }))).toBe(REAL);
  });

  it("fails closed in production without the internal header, whatever else the client sent", () => {
    const forged = new Headers({ "x-real-ip": "6.6.6.6", "client-ip": "6.6.6.6", "x-forwarded-for": "6.6.6.6", "x-nf-client-connection-ip": "6.6.6.6" });
    expect(clientAddress(forged)).toBeUndefined();
    expect(backendRequestHeaders(forged, SECRET)).toBeNull();
  });

  it("refuses a malformed internal header", () => {
    expect(clientAddress(new Headers({ [CLIENT_IP_HEADER]: "not-an-ip" }))).toBeUndefined();
    expect(clientAddress(new Headers({ [CLIENT_IP_HEADER]: "6.6.6.6, 7.7.7.7" }))).toBeUndefined();
  });

  it("falls back to the first X-Forwarded-For entry under next dev only", () => {
    const local = new Headers({ "x-forwarded-for": "::1" });
    expect(clientAddress(local, { development: true })).toBe("::1");
    expect(clientAddress(local)).toBeUndefined();
    expect(clientAddress(new Headers({ "x-forwarded-for": "junk" }), { development: true })).toBeUndefined();
  });
});

describe("backendRequestHeaders", () => {
  const withClient = (extra: Record<string, string> = {}) => new Headers({ [CLIENT_IP_HEADER]: REAL, ...extra });

  it("replaces a client-sent proxy secret with ours", () => {
    expect(backendRequestHeaders(withClient({ [PROXY_SECRET_HEADER]: "forged" }), SECRET)!.get(PROXY_SECRET_HEADER)).toBe(SECRET);
  });

  it("removes a client-sent secret even when we have none (development)", () => {
    expect(backendRequestHeaders(withClient({ [PROXY_SECRET_HEADER]: "forged" }), undefined, { development: true })!.has(PROXY_SECRET_HEADER)).toBe(false);
  });

  it("sends exactly the derived address and none of the client's forwarding headers", () => {
    const out = backendRequestHeaders(
      withClient({ "x-forwarded-for": "6.6.6.6, 7.7.7.7", "x-real-ip": "6.6.6.6", "client-ip": "6.6.6.6", forwarded: "for=6.6.6.6", "x-nf-client-connection-ip": "6.6.6.6" }),
      SECRET,
    )!;
    expect(out.get("x-forwarded-for")).toBe(REAL);
    for (const h of ["x-real-ip", "client-ip", "forwarded", "x-nf-client-connection-ip", CLIENT_IP_HEADER, PATHNAME_HEADER]) expect(out.has(h), h).toBe(false);
  });

  it("keeps Cookie, Origin and Content-Type as they are", () => {
    const out = backendRequestHeaders(withClient({ cookie: "mssn_session=abc; other=1", origin: "https://mssnlautech.org", "content-type": "application/json" }), SECRET)!;
    expect(out.get("cookie")).toBe("mssn_session=abc; other=1");
    expect(out.get("origin")).toBe("https://mssnlautech.org");
    expect(out.get("content-type")).toBe("application/json");
  });

  it("does not modify the incoming headers", () => {
    const incoming = withClient({ [PROXY_SECRET_HEADER]: "forged" });
    backendRequestHeaders(incoming, SECRET);
    expect(incoming.get(PROXY_SECRET_HEADER)).toBe("forged");
  });
});

describe("backendBaseUrl", () => {
  it("accepts absolute http(s) URLs only", () => {
    expect(backendBaseUrl("https://api.example.onrender.com")?.origin).toBe("https://api.example.onrender.com");
    expect(backendBaseUrl("http://localhost:10000")?.origin).toBe("http://localhost:10000");
    for (const bad of [undefined, "", "localhost:10000", "ftp://x.example", "not a url"]) expect(backendBaseUrl(bad), String(bad)).toBeNull();
  });
});
