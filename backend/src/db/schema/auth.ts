import { sql } from "drizzle-orm";
import { boolean, check, index, pgTable, text, unique } from "drizzle-orm/pg-core";
import { timestamps, tstz } from "./_shared";

// Better Auth's tables (email and password only). Field names follow what its Drizzle adapter
// expects, so keep the JS property names. Ids are text because Better Auth generates them
// (the one place we do not use database-generated uuids).

export const user = pgTable(
  "user",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    /** Always stored lower-case and trimmed; the check below backs that up. */
    email: text("email").notNull(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    ...timestamps,
  },
  (t) => [
    unique("user_email_key").on(t.email),
    check("user_email_lowercase", sql`${t.email} = lower(btrim(${t.email}))`),
  ],
);

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    /** Opaque session secret. The cookie carries it signed. */
    token: text("token").notNull(),
    expiresAt: tstz("expires_at").notNull(),
    // Not populated: IP tracking is switched off so raw IPs are never stored.
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    ...timestamps,
  },
  (t) => [
    unique("session_token_key").on(t.token),
    index("session_user_id_idx").on(t.userId),
    index("session_expires_at_idx").on(t.expiresAt),
  ],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: tstz("access_token_expires_at"),
    refreshTokenExpiresAt: tstz("refresh_token_expires_at"),
    scope: text("scope"),
    /** scrypt hash for the "credential" provider. Never the password. */
    password: text("password"),
    ...timestamps,
  },
  (t) => [
    unique("account_provider_account_key").on(t.providerId, t.accountId),
    index("account_user_id_idx").on(t.userId),
  ],
);

/** Single-use reset tokens (stored hashed). Email verification tokens are signed JWTs and not stored. */
export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: tstz("expires_at").notNull(),
    ...timestamps,
  },
  (t) => [
    index("verification_identifier_idx").on(t.identifier),
    index("verification_expires_at_idx").on(t.expiresAt),
  ],
);
