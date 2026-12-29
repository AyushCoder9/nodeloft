
const get = (k: string) => process.env[k]?.trim() || undefined;

export const env = {
  url: get("APP_URL") ?? (get("VERCEL_PROJECT_PRODUCTION_URL") && get("VERCEL_ENV") === "production" ? `https://${get("VERCEL_PROJECT_PRODUCTION_URL")}` : get("VERCEL_URL") ? `https://${get("VERCEL_URL")}` : "http://localhost:3100"),
  onVercel: Boolean(get("VERCEL")),
  databaseUrl: get("DATABASE_URL"),
  authSecret: get("BETTER_AUTH_SECRET") ?? (get("VERCEL") ? undefined : "local-development-only-secret-not-for-production"),
  encryptionKey: get("ENCRYPTION_KEY") ?? (get("VERCEL") ? undefined : "local-development-only-key"),
  googleAi: get("GOOGLE_AI_API_KEY"),
  cloudflare: get("CF_ACCOUNT_ID") && get("CF_API_TOKEN") ? { account: get("CF_ACCOUNT_ID")!, token: get("CF_API_TOKEN")! } : undefined,
  r2: get("R2_BUCKET") && get("R2_ACCESS_KEY_ID") && get("R2_SECRET_ACCESS_KEY") && get("CF_ACCOUNT_ID")
    ? { bucket: get("R2_BUCKET")!, key: get("R2_ACCESS_KEY_ID")!, secret: get("R2_SECRET_ACCESS_KEY")!, account: get("CF_ACCOUNT_ID")! } : undefined,
  github: get("GITHUB_CLIENT_ID") && get("GITHUB_CLIENT_SECRET") ? { clientId: get("GITHUB_CLIENT_ID")!, clientSecret: get("GITHUB_CLIENT_SECRET")! } : undefined,
  google: get("GOOGLE_CLIENT_ID") && get("GOOGLE_CLIENT_SECRET") ? { clientId: get("GOOGLE_CLIENT_ID")!, clientSecret: get("GOOGLE_CLIENT_SECRET")! } : undefined,
  /** Replaces every AI call with labelled, predictable output. For local work and tests; ignored on Vercel. */
  testAi: get("AI_MODE") === "test" && !get("VERCEL"),
  cronSecret: get("CRON_SECRET"),
};
