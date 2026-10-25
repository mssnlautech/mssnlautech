import path from "node:path";
import { defineConfig } from "vitest/config";

// Unit tests for the plain TypeScript parts (API client, error mapping, proxy headers).
// Pages and components are checked by `next build` and by hand.
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname) } },
  test: { include: ["**/*.test.ts"], exclude: ["node_modules/**", ".next/**", "..mssn-preview/**"], environment: "node" },
});
