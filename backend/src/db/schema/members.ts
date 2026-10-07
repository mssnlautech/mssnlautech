import { sql } from "drizzle-orm";
import { check, pgEnum, pgTable, text, uniqueIndex } from "drizzle-orm/pg-core";
import { genderValues, levels } from "../../domain/academics";
import { pk, timestamps } from "./_shared";

export const genderEnum = pgEnum("gender", genderValues);
export const levelEnum = pgEnum("level", levels);

/**
 * Student profile, 1:1 with the auth user (Better Auth, next task). Email, password and
 * sessions live on the auth tables, never here. user_id gets a foreign key to the auth
 * user table in that task.
 *
 * faculty / department / residential_area are plain text, validated by zod in the app,
 * because those lists are still unconfirmed and a Postgres enum is painful to change.
 */
export const members = pgTable(
  "members",
  {
    id: pk(),
    userId: text("user_id").notNull(),
    fullName: text("full_name").notNull(),
    matricNumber: text("matric_number").notNull(),
    faculty: text("faculty").notNull(),
    department: text("department").notNull(),
    level: levelEnum("level").notNull(),
    gender: genderEnum("gender").notNull(),
    residentialArea: text("residential_area").notNull(),
    ...timestamps,
  },
  (t) => [
    // Session -> member lookup on every portal request.
    uniqueIndex("members_user_id_key").on(t.userId),
    uniqueIndex("members_matric_number_key").on(t.matricNumber),
    // 10 digits starting with the year of entry (MIN_MATRIC_YEAR = 2000 in lib/auth/config.ts).
    check("members_matric_number_format", sql`${t.matricNumber} ~ '^20[0-9]{8}$'`),
    check("members_full_name_length", sql`char_length(${t.fullName}) between 3 and 120`),
    check("members_department_length", sql`char_length(${t.department}) between 2 and 100`),
    check("members_faculty_length", sql`char_length(${t.faculty}) between 2 and 100`),
    check("members_residential_area_length", sql`char_length(${t.residentialArea}) between 2 and 60`),
  ],
);
