import next from "eslint-config-next/core-web-vitals";
import ts from "eslint-config-next/typescript";
export default [{ ignores: ["src/app/.well-known/**"] }, ...next, ...ts, { rules: {
  // Images are private files or already sized, so the image optimiser would only add a paid step.
  "@next/next/no-img-element": "off", "@next/next/no-location-assign-relative-destination": "off",
  "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
  // Reading a prop once into state on open is intended in dialogs and the editor.
  "react-hooks/set-state-in-effect": "off", "react-hooks/refs": "off", "react-hooks/purity": "off", "react-hooks/immutability": "off",
} },
// The engine must stay free of the web framework, so it can run in tests and inside durable workflows.
{ files: ["src/engine/**"], rules: { "no-restricted-imports": ["error", { patterns: ["react*", "next*", "@xyflow/*", "@/server/*", "@/ui/*", "@/editor/*"] }] } },
{ files: ["src/server/engine/**", "src/nodes/**"], rules: { "no-restricted-imports": ["error", { patterns: ["next*", "@/server/auth", "@/server/http"] }] } }];
