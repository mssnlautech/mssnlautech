// Brevo double opt-in: POST /v3/contacts/doubleOptinConfirmation makes Brevo email the address a
// confirmation link from the DOI template. The contact joins the list only after it is clicked.
// Reference: https://developers.brevo.com/reference/create-doi-contact

const DOI_URL = "https://api.brevo.com/v3/contacts/doubleOptinConfirmation";
const TIMEOUT_MS = 5_000;

export type DoiConfig = {
  apiKey: string;
  listId: number;
  templateId: number;
  redirectionUrl: string;
  fetchImpl?: typeof fetch;
  /** Tests shorten this. */
  timeoutMs?: number;
};

/** Just what is needed from a pino or Fastify request logger. */
type ErrorLog = { error: (obj: Record<string, unknown>, msg: string) => void };

/** "accepted": Brevo took the request (or refused it for a reason we must not reveal). "unavailable": try again later. */
export type DoiResult = "accepted" | "unavailable";

/** The exact request body Brevo documents. Nothing from the client reaches it except the validated email. */
export function doiPayload(cfg: Pick<DoiConfig, "listId" | "templateId" | "redirectionUrl">, email: string) {
  return {
    email,
    includeListIds: [cfg.listId],
    templateId: cfg.templateId,
    redirectionUrl: cfg.redirectionUrl,
  };
}

// Brevo answers 4xx with { code, message }. These codes mean our key, account or template is
// wrong, which is the same for every address, so they are reported as unavailable (503).
const CONFIG_CODES = new Set([
  "unauthorized",
  "permission_denied",
  "document_not_found",
  "missing_parameter",
  "account_under_validation",
  "not_enough_credits",
  "api-key not found",
  "Authentication failed",
  "Insufficient credits",
]);

/** Brevo's short code, or "unknown". Codes are an enum; anything that is not code-shaped is dropped. */
function safeCode(body: unknown) {
  const code = (body as { code?: unknown } | null)?.code;
  return typeof code === "string" && /^[A-Za-z0-9 _.-]{1,64}$/.test(code) ? code : "unknown";
}

/**
 * Brevo's human-readable message for a 4xx, which is what explains a refusal (for example "An
 * active DOI template does not exist"). Anything email-shaped is masked in case it echoes the
 * address, control characters are dropped and the length is capped.
 */
function safeMessage(body: unknown) {
  const message = (body as { message?: unknown } | null)?.message;
  if (typeof message !== "string") return undefined;
  return message
    .replace(/[^\s@]+@[^\s@]+/g, "[email]")
    .replace(/\p{Cc}/gu, " ")
    .slice(0, 200);
}

/**
 * Asks Brevo to send the double opt-in email. Never throws. Logs at most the HTTP status,
 * Brevo's error code and, for a 4xx, its message with any address masked; the request log line
 * carries our request id. The address, the key and the rest of Brevo's reply are never logged.
 */
export function createDoiClient(cfg: DoiConfig) {
  const doFetch = cfg.fetchImpl ?? fetch;
  const timeoutMs = cfg.timeoutMs ?? TIMEOUT_MS;

  return async function requestDoubleOptIn(email: string, log: ErrorLog): Promise<DoiResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await doFetch(DOI_URL, {
        method: "POST",
        headers: { "api-key": cfg.apiKey, "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(doiPayload(cfg, email)),
        signal: controller.signal,
        redirect: "error",
      });

      // 201 for a new contact. Brevo is also seen to answer 204 for one it already has.
      if (res.ok) {
        await res.body?.cancel().catch(() => undefined);
        return "accepted";
      }

      const reply = await res.json().catch(() => null);
      const code = safeCode(reply);
      const detail = res.status < 500 ? { message: safeMessage(reply) } : {};
      if (res.status === 401 || res.status === 403 || res.status === 429 || res.status >= 500 || CONFIG_CODES.has(code)) {
        log.error({ provider: "brevo", status: res.status, code, ...detail }, "newsletter signup failed upstream");
        return "unavailable";
      }
      // Any other refusal may depend on the address (already listed, blocklisted, ...). Answering it
      // differently would tell a stranger something about that address, so it is reported as
      // accepted, and logged loudly enough to be noticed if it turns out to be ours.
      log.error({ provider: "brevo", status: res.status, code, ...detail }, "newsletter signup refused upstream");
      return "accepted";
    } catch (err) {
      const reason = controller.signal.aborted ? "timeout" : "network";
      log.error({ provider: "brevo", reason, errorName: err instanceof Error ? err.name : "unknown" }, "newsletter signup failed upstream");
      return "unavailable";
    } finally {
      clearTimeout(timer);
    }
  };
}

export type DoiClient = ReturnType<typeof createDoiClient>;
