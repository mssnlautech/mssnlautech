// TODO: DELETE BEFORE MERGE. Temporary probe for the Netlify preview: shows which client-IP headers
// actually reach a route handler (a Netlify Function) so we can pick a trustworthy one.
// Compare with the x-debug-* response headers proxy.ts adds on the same request. `derivedClientIp`
// is what lib/auth/session.ts would use: clientAddress() over the headers this handler received.

import { clientAddress } from "@/lib/backend-headers";
import { IP_TEST_HEADERS } from "@/lib/iptest";

type NetlifyGlobal = { context?: { ip?: unknown } };

export function GET(request: Request) {
  const headers = Object.fromEntries(IP_TEST_HEADERS.map((name) => [name, request.headers.get(name)]));
  // Netlify Functions expose a global `Netlify` object; whether `Netlify.context.ip` is set inside
  // a Next.js route handler is exactly what this probe is meant to find out.
  const netlify = (globalThis as { Netlify?: NetlifyGlobal }).Netlify;
  const platformIp = typeof netlify?.context?.ip === "string" ? netlify.context.ip : null;
  return Response.json(
    {
      seenBy: "route-handler",
      headers,
      derivedClientIp: clientAddress(request.headers, { development: process.env.NODE_ENV === "development" }) ?? null,
      platformIp,
      netlifyGlobalPresent: netlify !== undefined,
    },
    { headers: { "cache-control": "no-store" } },
  );
}
