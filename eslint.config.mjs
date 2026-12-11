import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Preuves de la Mission 8 (scripts Node CommonJS + résultats JSON, hors code applicatif)
    "tests/evidence-mission-8/**",
  ]),
]);

export default eslintConfig;
