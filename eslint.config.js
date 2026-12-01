import { houseStyle } from "./vendor/house-style/eslint.config.js";

export default [
  ...houseStyle({
    root: import.meta.dirname,
    web: "web/src",
    playwright: ["web/e2e/**"],
    tailwind: { css: "web/src/styles/index.css", order: true },
    server: "server/src",
    scripts: ["scripts", "docs/images"],
    console: ["cli/src/index.ts", "server/src/server.ts", "server/src/seed.ts"],
    assertFunctionNames: ["expect", "expectTypeOf", "expectError", "expectUnauthorized"],
    ignores: ["data/**"],
  }),
  {
    name: "satchel/process-env-warns",
    files: ["cli/src/index.ts"],
    rules: { "n/no-process-env": "warn" },
  },
];
