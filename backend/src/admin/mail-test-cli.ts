import { parseArgs } from "node:util";
import { verificationEmail } from "../auth/emails";
import { verificationUrl } from "../auth/links";
import { sendViaBrevo } from "../auth/mailer";
import { lookupEmailSchema } from "../domain/email";
import { loadEnv } from "../env";

// One-off command: npm run mail:test -- you@example.com --confirm
// Sends the real verification email (same template, sender and Reply-To as production) to one
// address, to check inbox placement. The link in it carries a dummy token and does nothing.
// Prints only the HTTP status and Brevo's message id: never the key, the address or the reply.

const USAGE = "Usage: npm run mail:test -- <address> --confirm\n";

async function main() {
  let parsed;
  try {
    parsed = parseArgs({ options: { confirm: { type: "boolean", default: false } }, allowPositionals: true, strict: true });
  } catch {
    process.stderr.write(USAGE);
    process.exit(1);
  }
  const { values, positionals } = parsed;

  if (positionals.length !== 1) {
    process.stderr.write(USAGE);
    process.exit(1);
  }
  if (!values.confirm) {
    process.stderr.write(`This sends a real email through Brevo. Pass --confirm to send it.\n${USAGE}`);
    process.exit(1);
  }
  const to = lookupEmailSchema.safeParse(positionals[0]);
  if (!to.success) {
    process.stderr.write("That is not a valid email address.\n");
    process.exit(1);
  }

  const env = loadEnv();
  const mail = verificationEmail({
    to: to.data,
    name: "",
    url: verificationUrl(env.APP_URL, "mail-test-not-a-real-token"),
  });
  const { status, messageId } = await sendViaBrevo(
    { apiKey: env.BREVO_API_KEY, fromAddress: env.MAIL_FROM_ADDRESS, fromName: env.MAIL_FROM_NAME, replyTo: env.MAIL_REPLY_TO_ADDRESS },
    mail,
  );
  process.stdout.write(`status: ${status}\nmessage id: ${messageId ?? "none"}\n`);
  if (status < 200 || status >= 300) process.exitCode = 1;
}

main().catch((err: unknown) => {
  // The env error names variables only. Anything else gets its name, never its message.
  const message = err instanceof Error && err.message.startsWith("Invalid environment") ? err.message : `request failed (${err instanceof Error ? err.name : "unknown"})`;
  process.stderr.write(`${message}\n`);
  process.exit(1);
});
