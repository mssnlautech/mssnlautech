import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist/**", "node_modules/**", "src/db/migrations/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "no-console": "error",
      // request.ip believes X-Forwarded-For whether or not the proxy secret was checked.
      "no-restricted-properties": [
        "error",
        { object: "request", property: "ip", message: "Use request.clientIp (auth/proxy.ts)." },
        { object: "req", property: "ip", message: "Use req.clientIp (auth/proxy.ts)." },
      ],
    },
  },
);
