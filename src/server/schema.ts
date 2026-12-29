import { sql } from "drizzle-orm";
import { bigint, boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import type { Graph, NodeOutcome, RunStatus } from "@/engine/types";

const at = (name: string) => timestamp(name, { withTimezone: true });
const created = () => at("created_at").notNull().defaultNow();

// Login (the shape Better Auth expects)
export const user = pgTable("user", {
  id: text("id").primaryKey(), name: text("name").notNull(), email: text("email").notNull().unique(), emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"), isAnonymous: boolean("is_anonymous").default(false), createdAt: created(), updatedAt: at("updated_at").notNull().defaultNow(),
});
export const session = pgTable("session", {
  id: text("id").primaryKey(), expiresAt: at("expires_at").notNull(), token: text("token").notNull().unique(), createdAt: created(), updatedAt: at("updated_at").notNull().defaultNow(),
  ipAddress: text("ip_address"), userAgent: text("user_agent"), userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
}, (t) => [index("session_user").on(t.userId)]);
export const account = pgTable("account", {
  id: text("id").primaryKey(), accountId: text("account_id").notNull(), providerId: text("provider_id").notNull(), userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"), refreshToken: text("refresh_token"), idToken: text("id_token"), accessTokenExpiresAt: at("access_token_expires_at"), refreshTokenExpiresAt: at("refresh_token_expires_at"),
  scope: text("scope"), password: text("password"), createdAt: created(), updatedAt: at("updated_at").notNull().defaultNow(),
}, (t) => [index("account_user").on(t.userId)]);
export const verification = pgTable("verification", {
  id: text("id").primaryKey(), identifier: text("identifier").notNull(), value: text("value").notNull(), expiresAt: at("expires_at").notNull(), createdAt: created(), updatedAt: at("updated_at").notNull().defaultNow(),
}, (t) => [index("verification_identifier").on(t.identifier)]);

const owner = () => text("owner_id").notNull().references(() => user.id, { onDelete: "cascade" });

export const workflow = pgTable("workflow", {
  id: text("id").primaryKey(), ownerId: owner(), name: text("name").notNull(), graph: jsonb("graph").$type<Graph>().notNull(),
  /** Goes up with every save, so two open tabs cannot overwrite each other unnoticed. */
  rev: integer("rev").notNull().default(1),
  /** Latest result of each node, shown when the workflow opens. */
  results: jsonb("results").$type<Record<string, NodeOutcome>>().notNull().default({}),
  template: text("template"), remixOf: text("remix_of"), createdAt: created(), updatedAt: at("updated_at").notNull().defaultNow(),
}, (t) => [index("workflow_owner").on(t.ownerId, t.updatedAt.desc())]);

export const version = pgTable("workflow_version", {
  id: text("id").primaryKey(), workflowId: text("workflow_id").notNull().references(() => workflow.id, { onDelete: "cascade" }), number: integer("number").notNull(),
  name: text("name"), by: text("by").$type<"you" | "agent" | "auto" | "publish">().notNull(), graph: jsonb("graph").$type<Graph>().notNull(), createdAt: created(),
}, (t) => [uniqueIndex("version_number").on(t.workflowId, t.number)]);

export const run = pgTable("run", {
  id: text("id").primaryKey(), ownerId: owner(), workflowId: text("workflow_id").references(() => workflow.id, { onDelete: "cascade" }), appId: text("app_id"),
  engineRun: text("engine_run"), status: text("status").$type<RunStatus>().notNull(), source: text("source").$type<"editor" | "app" | "api" | "mcp" | "compare" | "agent">().notNull(),
  nodes: jsonb("nodes").$type<{ id: string; title: string; type: string }[]>().notNull(), results: jsonb("results").$type<Record<string, NodeOutcome>>().notNull().default({}),
  error: text("error"), startedAt: at("started_at").notNull().defaultNow(), endedAt: at("ended_at"),
}, (t) => [index("run_workflow").on(t.workflowId, t.startedAt.desc()), index("run_owner").on(t.ownerId, t.startedAt.desc())]);

export const nodeCache = pgTable("node_cache", {
  ownerId: owner(), key: text("key").notNull(), outcome: jsonb("outcome").$type<NodeOutcome>().notNull(), createdAt: created(),
}, (t) => [primaryKey({ columns: [t.ownerId, t.key] }), index("cache_age").on(t.createdAt)]);

export const asset = pgTable("asset", {
  id: text("id").primaryKey(), ownerId: owner(), kind: text("kind").$type<"image" | "video" | "audio">().notNull(), name: text("name").notNull(), mime: text("mime").notNull(),
  bytes: bigint("bytes", { mode: "number" }).notNull().default(0), width: integer("width"), height: integer("height"), seconds: integer("seconds"), hash: text("hash").notNull(),
  fileKey: text("file_key").notNull(), thumbKey: text("thumb_key"), source: text("source").$type<"upload" | "run" | "template">().notNull(), madeWith: jsonb("made_with").$type<{ node?: string; prompt?: string; model?: string; workflow?: string }>(),
  folder: text("folder"), favorite: boolean("favorite").notNull().default(false), public: boolean("public").notNull().default(false), ready: boolean("ready").notNull().default(false),
  createdAt: created(), expiresAt: at("expires_at"),
}, (t) => [index("asset_owner").on(t.ownerId, t.createdAt.desc()), index("asset_expiry").on(t.expiresAt)]);

export const app = pgTable("app", {
  id: text("id").primaryKey(), workflowId: text("workflow_id").notNull().references(() => workflow.id, { onDelete: "cascade" }), ownerId: owner(), slug: text("slug").notNull().unique(),
  name: text("name").notNull(), description: text("description").notNull().default(""), graph: jsonb("graph").$type<Graph>().notNull(), results: jsonb("results").$type<Record<string, NodeOutcome>>().notNull().default({}),
  version: integer("version").notNull().default(1), live: boolean("live").notNull().default(true),
  /** private: only the owner's keys. link: anyone with the address. gallery: listed. */
  visibility: text("visibility").$type<"private" | "link" | "gallery">().notNull().default("link"), cover: text("cover"), remixes: integer("remixes").notNull().default(0), runs: integer("runs").notNull().default(0),
  hidden: boolean("hidden").notNull().default(false), createdAt: created(), updatedAt: at("updated_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("app_workflow").on(t.workflowId), index("app_gallery").on(t.visibility, t.remixes.desc())]);

export const report = pgTable("report", {
  appId: text("app_id").notNull().references(() => app.id, { onDelete: "cascade" }), userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }), reason: text("reason").notNull(), createdAt: created(),
}, (t) => [primaryKey({ columns: [t.appId, t.userId] })]);

export const apiKey = pgTable("api_key", {
  id: text("id").primaryKey(), ownerId: owner(), name: text("name").notNull(), hash: text("hash").notNull().unique(), hint: text("hint").notNull(), createdAt: created(), usedAt: at("used_at"),
});
export const providerKey = pgTable("provider_key", {
  ownerId: owner(), provider: text("provider").notNull(), sealed: text("sealed").notNull(), hint: text("hint").notNull(), createdAt: created(),
}, (t) => [primaryKey({ columns: [t.ownerId, t.provider] })]);

export const usage = pgTable("usage_counter", {
  scope: text("scope").notNull(), metric: text("metric").notNull(), day: text("day").notNull().default(sql`to_char(now() at time zone 'utc', 'YYYY-MM-DD')`), used: integer("used").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.scope, t.metric, t.day] })]);

export const agentThread = pgTable("agent_thread", {
  workflowId: text("workflow_id").primaryKey().references(() => workflow.id, { onDelete: "cascade" }), messages: jsonb("messages").$type<unknown[]>().notNull().default([]), updatedAt: at("updated_at").notNull().defaultNow(),
});
