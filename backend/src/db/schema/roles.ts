import { sql } from "drizzle-orm";
import { check, index, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { pk, timestamps } from "./_shared";
import { members } from "./members";

/** Admin roles. A member with no member_roles row is an ordinary member. Rows are seeded by a migration. */
export const roles = pgTable(
  "roles",
  {
    id: pk(),
    /** super_admin | pro | general_secretary | financial_secretary | director_of_studies | madrasah_coordinator | welfare (routes/admin.ts ROLE_KEYS) */
    key: text("key").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    ...timestamps,
  },
  (t) => [
    unique("roles_key_key").on(t.key),
    check("roles_key_format", sql`${t.key} ~ '^[a-z][a-z_]{1,39}$'`),
  ],
);

export const memberRoles = pgTable(
  "member_roles",
  {
    id: pk(),
    memberId: uuid("member_id").notNull().references(() => members.id, { onDelete: "cascade" }),
    roleId: uuid("role_id").notNull().references(() => roles.id, { onDelete: "cascade" }),
    /** Who granted it. Becomes null if that admin is later deleted. */
    grantedBy: uuid("granted_by").references(() => members.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    unique("member_roles_member_role_key").on(t.memberId, t.roleId),
    index("member_roles_role_id_idx").on(t.roleId),
    index("member_roles_granted_by_idx").on(t.grantedBy),
  ],
);
