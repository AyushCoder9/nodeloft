import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { anonymous } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb, schema } from "./db";
import { env } from "./env";

async function build() {
  const db = await getDb();
  if (!env.authSecret) throw new Error("BETTER_AUTH_SECRET is not set.");
  return betterAuth({
    appName: "Nodeloft", baseURL: env.url, secret: env.authSecret,
    trustedOrigins: [env.url, ...(env.onVercel ? [`https://${process.env.VERCEL_URL}`] : ["http://localhost:3100", "http://127.0.0.1:3100"])],
    database: drizzleAdapter(db, { provider: "pg", schema }),
    socialProviders: { ...(env.github && { github: env.github }), ...(env.google && { google: env.google }) },
    // Lets browser tests create full accounts. Never on in production.
    emailAndPassword: { enabled: env.testAi },
    // The signed cookie answers "who is this?" without a database call for five minutes.
    session: { expiresIn: 60 * 60 * 24 * 60, cookieCache: { enabled: true, maxAge: 300 } },
    // The library allows three sign-ins per ten seconds, too few for a shared office or school network.
    rateLimit: { enabled: true, window: 60, max: 120, customRules: { "/sign-in/anonymous": { window: 60, max: 30 }, "/sign-in/social": { window: 60, max: 30 }, "/get-session": false } },
    account: { accountLinking: { enabled: true, trustedProviders: ["github", "google"] } },
    advanced: { ipAddress: { ipAddressHeaders: ["x-forwarded-for"] } },
    plugins: [
      anonymous({
        emailDomainName: "guest.nodeloft.invalid", generateName: () => "Guest",
        // Signing in keeps everything the guest made.
        onLinkAccount: async ({ anonymousUser, newUser }) => {
          const from = anonymousUser.user.id, to = newUser.user.id, d = await getDb();
          if (from === to) return;
          for (const t of [schema.workflow, schema.run, schema.app] as const) await d.update(t).set({ ownerId: to }).where(eq(t.ownerId, from));
          await d.update(schema.asset).set({ ownerId: to, expiresAt: null }).where(eq(schema.asset.ownerId, from));
        },
      }),
      nextCookies(),
    ],
  });
}

const store = globalThis as unknown as { __auth?: ReturnType<typeof build> };
export const getAuth = () => (store.__auth ??= build().catch((e) => { store.__auth = undefined; throw e; }));

export interface Me { id: string; name: string; email: string; image?: string | null; guest: boolean }

/** The signed-in person, or null. Runs at most once per request. */
export const getMe = cache(async (): Promise<Me | null> => {
  const s = await (await getAuth()).api.getSession({ headers: await headers() });
  if (!s) return null;
  const u = s.user as typeof s.user & { isAnonymous?: boolean | null };
  return { id: u.id, name: u.name, email: u.email, image: u.image, guest: Boolean(u.isAnonymous) };
});

/** For pages: the signed-in person, or a trip to the sign-in page and back. */
export async function needMe(): Promise<Me> {
  const me = await getMe();
  if (!me) redirect(`/login?next=${encodeURIComponent((await headers()).get("x-path") ?? "/home")}`);
  return me;
}
