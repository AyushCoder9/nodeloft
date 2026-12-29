import { neon } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import { env } from "./env";
import * as schema from "./schema";

export type Db = NeonHttpDatabase<typeof schema>;
const store = globalThis as unknown as { __db?: Promise<Db> };

/** Neon in production. Without DATABASE_URL, a local embedded Postgres in `.data/db`, so the app runs with no setup. */
async function open(): Promise<Db> {
  if (env.databaseUrl) return drizzle(neon(env.databaseUrl), { schema });
  if (env.onVercel) throw new Error("DATABASE_URL is not set.");
  const [{ PGlite }, { drizzle: local }, { migrate }, { mkdirSync }] = await Promise.all([import("@electric-sql/pglite"), import("drizzle-orm/pglite"), import("drizzle-orm/pglite/migrator"), import("node:fs")]);
  const dir = process.env.LOCAL_DATA_DIR ?? ".data";
  mkdirSync(dir, { recursive: true });
  const db = local(new PGlite(`${dir}/db`), { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  return db as unknown as Db;
}

export const getDb = () => (store.__db ??= open().catch((e) => { store.__db = undefined; throw e; }));
export { schema };
