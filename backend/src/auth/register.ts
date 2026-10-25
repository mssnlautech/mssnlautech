import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Database } from "../db";
import { account, members, user } from "../db/schema";
import type { RegisterInput } from "../domain/registration";
import type { Auth } from "./auth";
import { accountExistsEmail, registrationIncompleteEmail } from "./emails";
import { signInUrl } from "./links";
import type { Background, Mailer } from "./mailer";

export type RegisterOutcome = "created" | "email_taken" | "matric_taken";

/** Postgres reports unique violations as code 23505 with the constraint name. Drizzle wraps the driver error in `cause`. */
function uniqueViolation(err: unknown): string | null {
  for (let e: unknown = err, depth = 0; e && depth < 4; depth++) {
    const o = e as { code?: unknown; constraint?: unknown; cause?: unknown };
    if (o.code === "23505") return typeof o.constraint === "string" ? o.constraint : "";
    e = o.cause;
  }
  return null;
}

/**
 * Creates the auth user, its credential account and the member profile in ONE transaction, so
 * there is never an auth user without a profile (or the reverse). A taken email or matric
 * number rolls everything back and is reported as an outcome, never as an error.
 *
 * The password is hashed before anything else, in every case, so the slow part costs the same
 * whether or not the email is already registered.
 */
export async function registerMember(
  deps: { db: Database; auth: Auth },
  input: RegisterInput,
): Promise<{ outcome: RegisterOutcome; userId?: string }> {
  const ctx = await deps.auth.$context;
  const passwordHash = await ctx.password.hash(input.password);
  const userId = randomUUID();

  try {
    await deps.db.transaction(async (tx) => {
      await tx.insert(user).values({ id: userId, name: input.fullName, email: input.email, emailVerified: false });
      await tx.insert(account).values({
        id: randomUUID(),
        accountId: userId,
        providerId: "credential",
        userId,
        password: passwordHash,
      });
      await tx.insert(members).values({
        userId,
        fullName: input.fullName,
        matricNumber: input.matricNumber,
        faculty: input.faculty,
        department: input.department,
        level: input.level,
        gender: input.gender,
        residentialArea: input.residentialArea,
      });
    });
    return { outcome: "created", userId };
  } catch (err) {
    const constraint = uniqueViolation(err);
    if (constraint === "user_email_key") return { outcome: "email_taken" };
    if (constraint === "members_matric_number_key") return { outcome: "matric_taken" };
    throw err;
  }
}

/**
 * What happens after the (identical) HTTP response has been decided. Everything here runs off
 * the request path so its cost cannot be timed, and the only place the outcome shows is the
 * email the address owner receives.
 */
export function afterRegistration(
  deps: { db: Database; auth: Auth; mailer: Mailer; background: Background; appUrl: string; contactEmail: string },
  input: RegisterInput,
  outcome: RegisterOutcome,
) {
  const { db, auth, mailer, background, appUrl, contactEmail } = deps;

  if (outcome === "created") {
    background.run("register.verify", () => auth.api.sendVerificationEmail({ body: { email: input.email } }));
  } else if (outcome === "email_taken") {
    background.run("register.exists", async () => {
      const [existing] = await db
        .select({ name: user.name, emailVerified: user.emailVerified })
        .from(user)
        .where(eq(user.email, input.email));
      if (!existing) return;
      if (existing.emailVerified) {
        await mailer.send(accountExistsEmail({ to: input.email, name: existing.name, signInUrl: signInUrl(appUrl) }));
      } else {
        // They never confirmed: send a fresh link instead of leaving them stuck.
        await auth.api.sendVerificationEmail({ body: { email: input.email } });
      }
    });
  } else {
    // Generic on purpose: the email never says which detail clashed.
    background.run("register.incomplete", () =>
      mailer.send(registrationIncompleteEmail({ to: input.email, name: input.fullName, contactEmail })),
    );
  }
}
