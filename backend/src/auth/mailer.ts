import type { Logger } from "pino";

export type Mail = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

export interface Mailer {
  send(mail: Mail): Promise<void>;
}

const BREVO_URL = "https://api.brevo.com/v3/smtp/email";
const TIMEOUT_MS = 8_000;

/**
 * Brevo transactional email. Errors deliberately carry no detail: Brevo's reply can echo the
 * recipient, and recipients, links and tokens must never reach the logs.
 */
export function createBrevoMailer(opts: {
  apiKey: string;
  fromAddress: string;
  fromName: string;
  fetchImpl?: typeof fetch;
}): Mailer {
  const doFetch = opts.fetchImpl ?? fetch;
  return {
    async send(mail) {
      const res = await doFetch(BREVO_URL, {
        method: "POST",
        headers: { "api-key": opts.apiKey, "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          sender: { name: opts.fromName, email: opts.fromAddress },
          to: [{ email: mail.to }],
          subject: mail.subject,
          htmlContent: mail.html,
          textContent: mail.text,
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`mail provider returned ${res.status}`);
    },
  };
}

/** Runs promises off the request path and lets shutdown and tests wait for them. */
export class Background {
  private pending = new Set<Promise<unknown>>();
  constructor(private readonly log: Logger) {}

  run(label: string, fn: () => Promise<unknown>) {
    const p = Promise.resolve()
      .then(fn)
      .catch((err: unknown) => {
        // Name and message only: never the payload, which may hold addresses or tokens.
        this.log.error({ task: label, errorName: err instanceof Error ? err.name : "unknown" }, "background task failed");
      })
      .finally(() => this.pending.delete(p));
    this.pending.add(p);
  }

  async idle() {
    while (this.pending.size > 0) await Promise.allSettled([...this.pending]);
  }
}
