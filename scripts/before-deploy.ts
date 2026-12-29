/** Runs before a production build: placeholder results must never go live, and the database must be current. */
import saved from "../src/templates/results.json";
if (process.env.VERCEL_ENV === "production") {
  if (saved.kind !== "live") { console.error("Template results are placeholders. Run `npm run templates:build` with real keys first."); process.exit(1); }
  for (const k of ["DATABASE_URL", "BETTER_AUTH_SECRET", "ENCRYPTION_KEY", "CRON_SECRET"]) if (!process.env[k]) { console.error(`${k} is missing.`); process.exit(1); }
  await import("./migrate");
}
