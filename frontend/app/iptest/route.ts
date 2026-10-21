// TODO: DELETE BEFORE MERGE. Temporary probe for the Netlify preview: shows which client-IP headers
// actually reach a route handler (a Netlify Function) so we can pick a trustworthy one.
// Compare with the x-debug-* response headers proxy.ts adds on the same request.

import { IP_TEST_HEADERS } from "@/lib/iptest";

type NetlifyGlobal = { context?: { ip?: unknown } };

export function GET(request: Request) {
  const headers = Object.fromEntries(IP_TEST_HEADERS.map((name) => [name, request.headers.get(name)]));
  // Netlify Functions expose a global `Netlify` object; whether `Netlify.context.ip` is set inside
  // a Next.js route handler is exactly what this probe is meant to find out.
  const netlify = (globalThis as { Netlify?: NetlifyGlobal }).Netlify;
  const platformIp = typeof netlify?.context?.ip === "string" ? netlify.context.ip : null;
  return Response.json(
    { seenBy: "route-handler", headers, platformIp, netlifyGlobalPresent: netlify !== undefined },
    { headers: { "cache-control": "no-store" } },
  );
}
