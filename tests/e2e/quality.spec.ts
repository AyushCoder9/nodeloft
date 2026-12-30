import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { graph, guest, live, openTemplate, saved, watch } from "./helpers";

const PUBLIC = ["/", "/templates", "/gallery", "/docs", "/watch", "/engineering", "/privacy", "/login"];
const account = async (page: Page, name: string) => { await page.goto("/login"); expect((await page.request.post("/api/auth/sign-up/email", { data: { name, email: `${name}-${Date.now()}@example.com`, password: "a-long-test-password" }, headers: { origin: new URL(page.url()).origin } })).status()).toBe(200); };

test("public pages: no errors, no sideways scrolling, readable by assistive tools", async ({ browser }) => {
  for (const theme of ["dark", "light"]) for (const size of [{ width: 1360, height: 850 }, { width: 375, height: 800 }]) {
    const c = await browser.newContext({ viewport: size, reducedMotion: "reduce" }), page = await c.newPage(), errors = watch(page);
    await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
    for (const url of PUBLIC) {
      await page.goto(url); await page.waitForTimeout(250);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${url} at ${size.width}`).toBeLessThanOrEqual(0);
      const bad = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations.map((v) => `${url} ${theme} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
      expect(bad).toEqual([]);
    }
    expect(errors).toEqual([]); await c.close();
  }
});

test("signed-in pages and the editor are readable by assistive tools", async ({ page }) => {
  await guest(page);
  const check = async (what: string) => expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).exclude(".react-flow__attribution").analyze()).violations.map((v) => `${what} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ") + " " + n.failureSummary?.split("\n")[1]).join(" | ")}`)).toEqual([]);
  for (const u of ["/home", "/workflows", "/assets", "/settings", "/tools/image", "/tools/enhance"]) { await page.goto(u); await page.waitForTimeout(400); await check(u); }
  await openTemplate(page, "Product photo to three ad posters"); await check("editor");
  for (const p of ["Agent", "Runs", "Versions"]) { await page.getByRole("button", { name: p, exact: true }).click(); await page.waitForTimeout(300); await check(`editor ${p}`); }
});

test("home page stays light", async ({ page }) => {
  let js = 0;
  page.on("response", async (r) => { if (r.url().includes(".js")) js += (await r.request().sizes().catch(() => null))?.responseBodySize ?? 0; });
  await page.goto("/", { waitUntil: "networkidle" });
  console.log(`home page JavaScript: ${Math.round(js / 1024)} KB`);
  expect(js / 1024).toBeLessThan(260);
});

test("the editor stays smooth with 200 nodes", async ({ page }) => {
  await guest(page); await page.getByRole("button", { name: "Or start with an empty canvas" }).click(); await page.waitForURL("**/w/**");
  await expect(page.getByText("An empty canvas")).toBeVisible();
  await page.evaluate(() => { const s = (window as unknown as { __editor: { getState: () => { change: (c: unknown[]) => void } } }).__editor.getState(), c: unknown[] = []; for (let i = 0; i < 200; i++) { c.push({ do: "add", id: `n${i}`, type: i % 5 ? "ai.text" : "input.text", x: (i % 20) * 380, y: Math.floor(i / 20) * 460, params: i % 5 ? { prompt: "x" } : { text: "x" } }); if (i % 5) c.push({ do: "connect", from: `n${i - 1}`, fromPort: "text", to: `n${i}`, toPort: "context" }); } s.change(c); });
  await page.keyboard.press("Escape"); await page.waitForTimeout(500);
  const fps = async (move: (i: number) => Promise<void>) => { await page.evaluate(() => { const w = window as unknown as { __f: number[] }; w.__f = []; let last = performance.now(); const t = (n: number) => { w.__f.push(n - last); last = n; requestAnimationFrame(t); }; requestAnimationFrame(t); }); for (let i = 0; i < 60; i++) await move(i); return page.evaluate(() => { const f = (window as unknown as { __f: number[] }).__f.slice(2).sort((a, b) => a - b); return { median: Math.round(1000 / f[Math.floor(f.length / 2)]!), slow: Math.round(f[Math.floor(f.length * 0.95)]!) }; }); };
  const pan = await fps(async (i) => { await page.mouse.move(600, 400); await page.mouse.wheel(i % 2 ? 30 : 24, 12); });
  const box = (await page.locator("[data-node]").first().boundingBox())!; await page.mouse.move(box.x + 20, box.y + 6); await page.mouse.down();
  const drag = await fps(async (i) => { await page.mouse.move(box.x + 20 + i * 4, box.y + 6 + i * 2); }); await page.mouse.up();
  console.log("200 nodes: pan", pan, "drag", drag);
  expect(pan.median).toBeGreaterThanOrEqual(50); expect(drag.median).toBeGreaterThanOrEqual(40);
});

test("the public API and MCP run a published workflow", async ({ page, request }) => {
  test.skip(live, "Needs a test account");
  await account(page, "api"); await openTemplate(page, "Three prompts, one judge"); await saved(page);
  const id = (await graph(page)).id, origin = new URL(page.url()).origin, app = await (await page.request.put(`/api/workflows/${id}/publish`, { data: { name: "Judge", description: "Picks the best", visibility: "gallery" }, headers: { origin } })).json();
  const { key } = await (await page.request.post("/api/keys", { data: { name: "test" }, headers: { origin } })).json(), auth = { authorization: `Bearer ${key}` };
  expect((await request.get(`/api/v1/apps/${app.slug}`)).status()).toBe(401);
  expect((await (await request.get(`/api/v1/apps/${app.slug}`, { headers: auth })).json()).inputs[0]).toMatchObject({ name: "Task", type: "text" });
  const started = await (await request.post(`/api/v1/apps/${app.slug}`, { headers: auth, data: { inputs: { Task: "Explain tides" } } })).json();
  const done = await (await request.get(`/api/v1/runs/${started.run}?wait=30`, { headers: auth })).json();
  expect(done.status).toBe("done"); expect(done.results[0].values[0].text).toContain("Test answer");
  expect((await request.post(`/api/v1/apps/${app.slug}`, { headers: auth, data: { inputs: { Nope: "x" } } })).status()).toBe(422);
  const rpc = async (method: string, params: object = {}) => { const r = await request.post("/api/mcp", { headers: { ...auth, accept: "application/json, text/event-stream", "content-type": "application/json", "mcp-protocol-version": "2025-06-18" }, data: { jsonrpc: "2.0", id: 1, method, params } }), t = await r.text(); return JSON.parse(t.includes("data: ") ? t.split("data: ").at(-1)! : t); };
  const tools = (await rpc("tools/list")).result.tools as { name: string }[], tool = app.slug.replace(/-/g, "_");
  expect(tools.map((t) => t.name)).toEqual(["list_workflows", tool]);
  const call = await rpc("tools/call", { name: tool, arguments: { task: "Explain the moon" } });
  expect(JSON.stringify(call.result.content)).toContain("Test answer");
  await page.goto("/gallery"); await expect(page.getByRole("link", { name: "Judge" })).toBeVisible();
});

test("one person cannot reach another person's work", async ({ browser }) => {
  const a = await browser.newContext(), b = await browser.newContext(), pa = await a.newPage(), pb = await b.newPage();
  await openTemplate(pa, "Three prompts, one judge"); await saved(pa); await guest(pb);
  const g = await graph(pa), id = g.id, origin = new URL(pa.url()).origin, h = { origin };
  for (const [m, u, d] of [["get", `/api/workflows/${id}`], ["patch", `/api/workflows/${id}`, { patch: { nodes: [], edges: [], gone: ["judge"], cut: [] }, rev: 1 }], ["delete", `/api/workflows/${id}`], ["get", `/api/workflows/${id}/versions`], ["put", `/api/workflows/${id}/publish`, { name: "Stolen", visibility: "link" }], ["post", "/api/runs", { workflow: id, graph: { nodes: [], edges: [] } }], ["get", `/api/agent?workflow=${id}`]] as const) expect((await pb.request.fetch(u, { method: m, headers: h, ...(d && { data: d }) })).status(), `${m} ${u}`).toBe(404);
  // A page on another website cannot act for a signed-in person.
  expect((await pa.request.delete(`/api/workflows/${id}`, { headers: { origin: "https://evil.example" } })).status()).toBe(403);
  // Private networks cannot be reached through a node.
  const run = await (await pa.request.post("/api/runs", { headers: h, data: { workflow: id, graph: { nodes: [{ id: "w", type: "input.web", x: 0, y: 0, params: { url: "http://169.254.169.254/latest/meta-data" } }], edges: [] } } })).json();
  await expect.poll(async () => (await (await pa.request.get(`/api/runs/${run.id}`)).json()).results.w?.error).toMatch(/Only public web addresses/);
  expect((await pa.goto(`/login?next=//evil.example`))!.status()).toBe(200); expect(await pa.content()).not.toContain('"next":"//evil');
  await a.close(); await b.close();
});
