import { sql } from "drizzle-orm";
import { check, integer, jsonb, numeric, pgTable, smallint, unique, uuid } from "drizzle-orm/pg-core";
import { pk, timestamps } from "./_shared";
import { members } from "./members";

/** One saved GPA record per member. */
export const gpaRecords = pgTable(
  "gpa_records",
  {
    id: pk(),
    memberId: uuid("member_id").notNull().references(() => members.id, { onDelete: "cascade" }),
    // numeric(3,2) comes back from node-postgres as a string; parse at the edge.
    cgpa: numeric("cgpa", { precision: 3, scale: 2 }).notNull(),
    target: numeric("target", { precision: 3, scale: 2 }).notNull(),
    scale: smallint("scale").notNull().default(5),
    unitsCompleted: integer("units_completed").notNull().default(0),
    /** The planner's draft courses, as the browser last saved them. Size-capped: it is client-supplied. */
    planner: jsonb("planner"),
    ...timestamps,
  },
  (t) => [
    unique("gpa_records_member_key").on(t.memberId),
    check("gpa_records_cgpa_range", sql`${t.cgpa} between 0 and ${t.scale}`),
    check("gpa_records_target_range", sql`${t.target} between 0 and ${t.scale}`),
    check("gpa_records_scale_range", sql`${t.scale} between 1 and 10`),
    check("gpa_records_units_range", sql`${t.unitsCompleted} between 0 and 400`),
    check("gpa_records_planner_size", sql`${t.planner} is null or pg_column_size(${t.planner}) <= 20000`),
  ],
);
