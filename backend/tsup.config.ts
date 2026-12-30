import { defineConfig } from "tsup";

// One bundled file per entry keeps cold starts short. Dependencies stay external (installed by
// npm ci). server.js is the API; the others are run on the server for staging (mssn-deploy).
export default defineConfig({
  entry: {
    server: "src/server.ts",
    migrate: "src/migrate.ts",
    "seed-staging": "src/seed-staging.ts",
    "staging-bootstrap": "src/staging-bootstrap.ts",
  },
  format: ["esm"],
  target: "node22",
  platform: "node",
  outDir: "dist",
  clean: true,
  sourcemap: true,
  splitting: false,
});
