import "server-only";
import { cookies, headers } from "next/headers";
import { PROXY_SECRET_HEADER, backendBaseUrl, clientAddress } from "@/lib/backend-headers";

// GET requests to the backend from server components. Asks BACKEND_URL directly, forwarding the
// visitor's session cookie and adding the proxy secret. Neither the secret nor the cookie value
// ever reaches the browser from here. The browser's own calls go through proxy.ts instead.

/** Production cookie name first; `mssn_session` is the development name. */
const SESSION_COOKIES = ["__Host-mssn_session", "mssn_session"] as const;

export type BackendResult<T> =
  | { ok: true; status: number; data: T }
  /** status 0: the backend was never asked or never answered (not configured, down, timed out). */
  | { ok: false; status: number; code: string };

const unavailable = { ok: false, status: 0, code: "backend_unavailable" } as const;

/**
 * GET a backend path as the signed-in visitor. Never throws. No session cookie at all answers
 * 401 without asking. Reading the request first makes every caller render per request.
 */
export async function backendGet<T>(path: `/api/${string}`): Promise<BackendResult<T>> {
  const jar = await cookies();
  const base = backendBaseUrl(process.env.BACKEND_URL);
  const secret = process.env.BACKEND_PROXY_SECRET || undefined;
  const development = process.env.NODE_ENV === "development";
  if (!base || (!secret && !development)) return unavailable;

  const name = SESSION_COOKIES.find((n) => jar.has(n));
  if (!name) return { ok: false, status: 401, code: "unauthorized" };

  const forward = new Headers({ accept: "application/json", cookie: `${name}=${jar.get(name)!.value}` });
  if (secret) forward.set(PROXY_SECRET_HEADER, secret);
  // The visitor's address (set by proxy.ts), so the backend's per-IP limits count them and not
  // this server. Unknown outside development: fail closed and don't ask the backend at all.
  const client = clientAddress(await headers(), { development });
  if (!client && !development) return unavailable;
  if (client) forward.set("x-forwarded-for", client);

  let res: Response;
  try {
    res = await fetch(new URL(path, base), { headers: forward, cache: "no-store", signal: AbortSignal.timeout(8_000) });
  } catch {
    return unavailable;
  }
  const body: unknown = await res.json().catch(() => null);
  if (res.ok) return { ok: true, status: res.status, data: (body ?? {}) as T };
  const code = (body as { error?: { code?: unknown } } | null)?.error?.code;
  return { ok: false, status: res.status, code: typeof code === "string" ? code : "unexpected_response" };
}
