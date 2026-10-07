import { defineConfig } from "tsup";

// One bundled file keeps cold starts short. Dependencies stay external (installed by npm ci).
export default defineConfig({
  entry: ["src/server.ts"],
  format: ["esm"],
  target: "node22",
  platform: "node",
  outDir: "dist",
  clean: true,
  sourcemap: true,
  splitting: false,
});
