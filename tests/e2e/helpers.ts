import { expect, type Page } from "@playwright/test";
export const live = Boolean(process.env.E2E_URL);
/** Fails the test when the page logs an error nobody expected. */
export function watch(page: Page) { const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e))); page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); }); return errors; }
export const guest = async (page: Page, to = "/home") => { await page.goto(`/login?next=${to}`); await page.getByRole("button", { name: "Continue as guest" }).click(); await page.waitForURL((u) => u.pathname === to); };
export const node = (page: Page, title: string) => page.locator("[data-node]").filter({ hasText: title }).first();
export const openTemplate = async (page: Page, name: string) => { await page.goto("/templates"); await page.locator("article").filter({ hasText: name }).getByRole("button", { name: "Open template" }).click(); await page.waitForURL("**/w/**"); await expect(page.locator("[data-node]").first()).toBeVisible(); };
export const saved = (page: Page) => expect(page.getByText("Saved", { exact: true }).first()).toBeVisible();
export const graph = (page: Page) => page.evaluate(() => { const s = (window as unknown as { __editor: { getState: () => { graph: { nodes: { id: string; type: string; x: number; y: number; title?: string; params: Record<string, unknown> }[]; edges: unknown[] }; past: unknown[]; id: string } } }).__editor.getState(); return { nodes: s.graph.nodes, edges: s.graph.edges, past: s.past.length, id: s.id }; });
export const runButton = (page: Page) => page.getByRole("banner").getByRole("button", { name: "Run", exact: true });
