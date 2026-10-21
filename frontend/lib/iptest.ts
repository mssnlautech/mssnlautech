// TODO: DELETE BEFORE MERGE. Headers compared by the temporary /iptest probe (app/iptest/route.ts
// and the marked block in proxy.ts).
export const IP_TEST_HEADERS = [
  "x-real-ip",
  "x-forwarded-for",
  "x-nf-client-connection-ip",
  "client-ip",
  "forwarded",
  "x-forwarded-host",
] as const;
