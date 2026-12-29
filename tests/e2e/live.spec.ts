import { expect, test } from "@playwright/test";
import { graph, guest, live, node, openTemplate, runButton, saved, watch } from "./helpers";

/** Checks the deployed site with real models. Run with E2E_URL=https://nodeloft.vercel.app */
test.skip(!live, "Only for the deployed site");
test.describe.configure({ timeout: 150_000 });

test("everything is connected", async ({ request }) => {
  const h = await (await request.get("/api/health")).json();
  expect(h).toMatchObject({ ok: true, templates: "live", testMode: false, login: { github: true, google: true } });
});
test("a visitor asks for a workflow and the real agent builds and runs it", async ({ page }) => {
  const errors = watch(page), t = Date.now();
  await page.goto("/"); await page.getByRole("textbox", { name: "Describe a workflow" }).first().fill("Write a haiku about the sea, then paint a picture for it"); await page.getByRole("button", { name: "Build it" }).first().click();
  await page.waitForURL("**/w/**"); await expect(page.getByText(/^Preview:/)).toBeVisible({ timeout: 90_000 }); console.log(`agent preview after ${Date.now() - t} ms`);
  await page.getByRole("button", { name: "Accept" }).click(); const g = await graph(page); console.log(g.nodes.map((n) => n.type).join(", ")); expect(g.nodes.some((n) => n.type === "ai.image")).toBe(true);
  const r = Date.now(); await runButton(page).click(); await expect(page.locator("[data-type='ai.image'] img")).toBeVisible({ timeout: 90_000 }); console.log(`picture after ${Date.now() - r} ms`);
  await expect(runButton(page)).toBeVisible({ timeout: 60_000 }); await page.waitForTimeout(800); await page.screenshot({ path: "test-results/live-agent.png" }); expect(errors).toEqual([]);
});
test("changing the brief redraws the posters, and an unchanged run is instant", async ({ page }) => {
  await openTemplate(page, "Product photo to three ad posters"); const t = Date.now(); await runButton(page).click(); await expect(page.getByText("Nothing changed, so saved results were used.")).toBeVisible(); console.log(`unchanged run ${Date.now() - t} ms`);
  const words = () => node(page, "Three headlines").locator(".nowheel").first().innerText(), before = await words();
  await node(page, "Brief").getByRole("textbox", { name: "Text" }).fill("A travel mug for cyclists. Tough, light, leak-proof."); const r = Date.now(); await runButton(page).click();
  await expect(runButton(page)).toBeVisible({ timeout: 90_000 }); console.log(`changed run ${Date.now() - r} ms`);
  expect(await words()).not.toBe(before); await expect(node(page, "Set the headline").locator("img")).toHaveCount(3); await expect(page.getByText("The connection was lost.")).toHaveCount(0); await page.getByRole("button", { name: "Runs", exact: true }).click(); await page.waitForTimeout(1500); await page.screenshot({ path: "test-results/live-posters.png" });
});
test("video frames work on the server", async ({ page }) => {
  await openTemplate(page, "Video to chapters and thumbnails"); await node(page, "Take four stills").click({ position: { x: 90, y: 18 } }); await page.getByLabel("Frames value").fill("2");
  await node(page, "Take four stills").getByRole("button", { name: /^Run/ }).click(); await expect(runButton(page)).toBeVisible({ timeout: 60_000 }); await expect(node(page, "Take four stills").locator("img")).toHaveCount(2);
});
test("uploads go straight to storage and stay private", async ({ page, browser }) => {
  await guest(page, "/assets"); await page.getByLabel("Upload files").setInputFiles("public/templates/files/desk.webp"); await expect(page.getByRole("button", { name: "Open desk.webp" })).toBeVisible({ timeout: 30_000 });
  const img = page.locator("figure img").first(); await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(100);
  const stranger = await browser.newContext(); expect((await stranger.request.get(new URL((await img.getAttribute("src"))!, page.url()).href)).status()).toBe(404); await stranger.close();
});
test("speed of the everyday calls", async ({ page }) => {
  await openTemplate(page, "Three prompts, one judge"); await saved(page); const id = (await graph(page)).id;
  const ms = await page.evaluate(async (w) => { const run = async (f: () => Promise<Response>) => { const l: number[] = []; for (let i = 0; i < 7; i++) { const t = performance.now(); await (await f()).text(); l.push(performance.now() - t); } return Math.round(l.sort((a, b) => a - b)[3]!); }; return { open: await run(() => fetch(`/api/workflows/${w}`)), list: await run(() => fetch("/api/workflows")) }; }, id);
  const t = Date.now(); await page.goto(`/w/${id}`); await expect(page.locator("[data-node]").first()).toBeVisible(); console.log("median ms", ms, "open workflow page", Date.now() - t, "ms");
});
test("both sign-in buttons lead to the right place", async ({ page }) => {
  for (const [name, host] of [["Continue with GitHub", "github.com"], ["Continue with Google", "accounts.google.com"]] as const) { await page.goto("/login"); await page.getByRole("button", { name }).click(); await page.waitForURL((u) => u.hostname === host, { timeout: 20_000 }); expect(decodeURIComponent(decodeURIComponent(page.url()))).toContain("nodeloft.vercel.app/api/auth/callback"); expect(await page.locator("body").innerText()).not.toMatch(/redirect_uri_mismatch|not associated|Error 40/); }
});
