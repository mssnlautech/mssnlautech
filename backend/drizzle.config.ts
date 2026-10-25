import { defineConfig } from "drizzle-kit";
import { migrationEnvSchema, parseEnv } from "./src/env";

// Local convenience: read backend/.env.local and backend/.env if present. .env.local takes
// precedence, and a variable already set in the shell is never overwritten. On Render the
// variables come from the service.
for (const file of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(file);
  } catch {
    // no file, fine
  }
}

// Generating a migration only diffs the schema files and needs no database.
const needsDatabase = !process.argv.includes("generate");

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema/index.ts",
  out: "./src/db/migrations",
  // Migrations always use the direct (unpooled) connection, never the pooled runtime URL.
  ...(needsDatabase
    ? { dbCredentials: { url: parseEnv(migrationEnvSchema, process.env).DATABASE_URL_UNPOOLED } }
    : {}),
  strict: true,
  verbose: true,
});
