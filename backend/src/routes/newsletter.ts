import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { consume, limiterKey, policies, resetBucket } from "../auth/rate-limit";
import type { TurnstileVerifier } from "../auth/turnstile";
import type { Database } from "../db";
import { emailSchema } from "../domain/email";
import type { Env } from "../env";
import { AppError, parseInput } from "../lib/errors";
import type { DoiClient } from "../newsletter/brevo";

export type NewsletterRouteDeps = {
  env: Env;
  db: Database;
  verifyTurnstile: TurnstileVerifier;
  requestDoubleOptIn: DoiClient;
  /** Minimum time (ms) before the success answer, so the paths that skip Brevo cannot be timed. Tests pass 0. */
  responseFloorMs: number;
};

/** The one success answer: the same for new, listed, unsubscribed, rate-limited and honeypot submissions. */
export const SUBSCRIBE_OK = {
  status: "ok",
  message: "Thanks! If you are not on the list yet, we have sent you an email to confirm your subscription.",
} as const;

// Shape first, rules second: the honeypot is checked before the email is judged, so a bot learns
// nothing from validation errors. Unknown keys are dropped.
const subscribeBody = z.object({
  email: z.string().max(320),
  website: z.string().max(500).optional(),
  turnstileToken: z.string().max(2048).optional(),
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const padTo = async (startedAt: number, floorMs: number) => {
  const left = floorMs - (Date.now() - startedAt);
  if (left > 0) await sleep(left);
};

export function newsletterRoutes(deps: NewsletterRouteDeps): FastifyPluginAsync {
  const { env, db, verifyTurnstile, requestDoubleOptIn, responseFloorMs } = deps;
  const key = (bucket: string, subject: string) => limiterKey(env.AUDIT_HMAC_SECRET, bucket, subject);

  return async (app) => {
    app.post("/api/newsletter/subscribe", async (request, reply) => {
      const startedAt = Date.now();
      const ok = async () => {
        await padTo(startedAt, responseFloorMs);
        return reply.send(SUBSCRIBE_OK);
      };
      // A silent drop answers exactly like a success. The log line names the reason only.
      const drop = (reason: string) => {
        request.log.info(`newsletter dropped: ${reason}`);
        return ok();
      };

      const body = parseInput(subscribeBody, request.body);
      // Honeypot: a hidden field people never fill. Looks like success, does nothing.
      if (body.website !== undefined && body.website !== "") return drop("honeypot");

      const { email } = parseInput(z.object({ email: emailSchema }), { email: body.email });

      const ipDecision = await consume(db, [
        { key: key("newsletter:ip-burst", request.clientIp), policy: policies.newsletterIpBurst },
        { key: key("newsletter:ip", request.clientIp), policy: policies.newsletterIp },
      ]);
      if (!ipDecision.allowed) {
        throw new AppError(429, "rate_limited", "Too many attempts. Please wait a little before trying again.", ipDecision.retryAfterSec);
      }

      // Fails closed: missing, rejected or unverifiable tokens all stop here.
      await verifyTurnstile(body.turnstileToken, request.clientIp);

      // Per address, after the captcha so nobody can use up a stranger's allowance for free. A
      // limited address gets the normal answer and no email: a 429 would say someone just tried it.
      const hourKey = key("newsletter:email", email);
      if (!(await consume(db, [{ key: hourKey, policy: policies.newsletterEmail }])).allowed) return drop("email rate limit");
      if (!(await consume(db, [{ key: key("newsletter:email-day", email), policy: policies.newsletterEmailDay }])).allowed) return drop("daily email cap");

      const result = await requestDoubleOptIn(email, request.log);
      if (result === "unavailable") {
        // Nothing was sent, so the hourly allowance is given back for the retry.
        await resetBucket(db, hourKey).catch(() => undefined);
        throw new AppError(503, "newsletter_unavailable", "We couldn't sign you up just now. Please try again in a few minutes.");
      }
      return ok();
    });
  };
}
