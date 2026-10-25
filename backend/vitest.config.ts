import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    setupFiles: ["test/setup.ts"],
    // PGlite start-up, migrations and scrypt hashing are slower than plain unit tests.
    testTimeout: 90_000,
    hookTimeout: 120_000,
  },
});
