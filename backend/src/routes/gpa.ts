import { eq } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import type { Database } from "../db";
import { gpaRecords } from "../db/schema";
import { gpaSchema } from "../domain/gpa";
import { parseInput } from "../lib/errors";

type GpaRow = typeof gpaRecords.$inferSelect;

/** numeric columns arrive as strings from pg; the API speaks numbers. */
const toGpa = (row: GpaRow) => ({
  cgpa: Number(row.cgpa),
  target: Number(row.target),
  scale: row.scale,
  unitsCompleted: row.unitsCompleted,
  planner: row.planner ?? null,
  updatedAt: row.updatedAt.toISOString(),
});

/** The member's saved GPA record and planner draft. Personal, so only ever the caller's own. */
export function gpaRoutes(opts: { db: Database }): FastifyPluginAsync {
  const { db } = opts;

  return async (app) => {
    app.get("/api/gpa", async (request) => {
      const [row] = await db.select().from(gpaRecords).where(eq(gpaRecords.memberId, request.auth!.memberId));
      return { gpa: row ? toGpa(row) : null };
    });

    // Saves the whole record. The planner replaces what was there; it is a draft, not a history.
    app.put("/api/gpa", async (request) => {
      const input = parseInput(gpaSchema, request.body);
      const values = {
        cgpa: input.cgpa.toFixed(2),
        target: input.target.toFixed(2),
        unitsCompleted: input.unitsCompleted,
        planner: input.planner,
      };
      const [row] = await db
        .insert(gpaRecords)
        .values({ memberId: request.auth!.memberId, ...values })
        .onConflictDoUpdate({ target: gpaRecords.memberId, set: { ...values, updatedAt: new Date() } })
        .returning();
      return { gpa: toGpa(row!) };
    });
  };
}
