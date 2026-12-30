import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { graph, guest, node, openTemplate, runButton, saved, watch } from "./helpers";

test("a visitor types a sentence, the agent builds it, they accept and run", async ({ page }) => {
  const errors = watch(page);
  await page.goto("/");
  await page.getByRole("textbox", { name: "Describe a workflow" }).first().fill("Turn a product photo into three ad posters");
  await page.getByRole("button", { name: "Build it" }).first().click();
  await page.waitForURL("**/w/**");
  await expect(page.getByText(/^Preview:/)).toBeVisible();
  expect((await graph(page)).nodes).toHaveLength(0); // Nothing changes before accepting.
  await page.screenshot({ path: "test-results/agent-preview.png" });
  await page.getByRole("button", { name: "Accept" }).click();
  expect((await graph(page)).nodes.length).toBeGreaterThan(4);
  await runButton(page).click();
  await expect(node(page, "Set the headline").locator("img")).toHaveCount(3, { timeout: 30_000 });
  await page.getByRole("button", { name: "Runs" }).click();
  await expect(page.getByText("Finished").first()).toBeVisible();
  await page.screenshot({ path: "test-results/editor-after-run.png" });
  await page.keyboard.press("Escape"); await page.locator(".react-flow__pane").click({ position: { x: 500, y: 20 } });
  await page.keyboard.press("ControlOrMeta+z");
  expect((await graph(page)).nodes).toHaveLength(0); // The whole build is one undo step.
  expect(errors).toEqual([]);
});

test("a template opens finished, and changing one node re-runs only that part", async ({ page }) => {
  const errors = watch(page);
  await openTemplate(page, "Three prompts, one judge");
  await expect(node(page, "Pick the best").locator(".nowheel").first()).toContainText(/\w{4,}/);
  await runButton(page).click();
  await expect(page.getByText("Nothing changed, so saved results were used.")).toBeVisible();
  await node(page, "Pick the best").getByRole("textbox", { name: "Prompt" }).fill("Choose the clearest answer.");
  await runButton(page).click();
  await page.getByRole("button", { name: "Runs" }).click();
  await expect(page.getByText(/3 reused/)).toBeVisible({ timeout: 20_000 });
  expect(errors).toEqual([]);
});

test("building by hand: add, wire, drag, undo, save and reload", async ({ page }) => {
  const errors = watch(page);
  await guest(page); await page.getByRole("button", { name: "Or start with an empty canvas" }).click(); await page.waitForURL("**/w/**");
  const add = async (q: string) => { await page.locator(".react-flow__pane").click({ position: { x: 700, y: 640 } }); await page.keyboard.press("/"); await page.getByRole("textbox", { name: "Search nodes" }).fill(q); await page.keyboard.press("Enter"); };
  await add("Type or paste"); await node(page, "Text").getByRole("textbox", { name: "Text" }).fill("hello");
  let g = await graph(page); const text = g.nodes[0]!;
  // Drag 200 px: exactly one undo step.
  const head = page.locator(`[data-node="${text.id}"] span`, { hasText: "Text" }).first(), box = (await head.boundingBox())!, before = g.past;
  await page.mouse.move(box.x + 5, box.y + 5); await page.mouse.down(); await page.mouse.move(box.x - 150, box.y - 60, { steps: 25 }); await page.mouse.up();
  g = await graph(page); expect(g.past).toBe(before + 1); expect(g.nodes[0]!.x).not.toBe(text.x);
  await page.keyboard.press("ControlOrMeta+z"); expect((await graph(page)).nodes[0]!.x).toBe(text.x); await page.keyboard.press("ControlOrMeta+Shift+z");
  // Drop a wire on empty space: only nodes that fit are offered, and it connects.
  const port = (await page.locator(`[data-node="${text.id}"] .react-flow__handle-right`).boundingBox())!;
  await page.mouse.move(port.x + 6, port.y + 6); await page.mouse.down(); await page.mouse.move(port.x + 220, port.y + 40, { steps: 12 }); await page.mouse.up();
  await expect(page.getByRole("dialog", { name: /Add a node for text/ })).toBeVisible(); await expect(page.getByRole("option", { name: /^Crop/ })).toHaveCount(0);
  await page.getByRole("textbox", { name: "Search nodes" }).fill("Ask AI"); await page.keyboard.press("Enter");
  g = await graph(page); expect(g.nodes).toHaveLength(2); expect(g.edges).toHaveLength(1);
  await saved(page); await page.reload(); await expect(page.locator("[data-node]")).toHaveCount(2);
  await page.keyboard.press("ControlOrMeta+z"); expect((await graph(page)).nodes).toHaveLength(2); // Undo never leaves this workflow.
  expect(errors).toEqual([]);
});

test("a run survives a refresh, waits for approval, and can be stopped", async ({ page }) => {
  await openTemplate(page, "Restyle with your approval");
  await node(page, "New look").getByRole("textbox", { name: "Text" }).fill("Make it a night scene");
  await runButton(page).click();
  await expect(page.getByRole("button", { name: "Yes, continue" })).toBeVisible({ timeout: 20_000 });
  await saved(page); await page.reload();
  await expect(page.getByRole("button", { name: "Yes, continue" })).toBeVisible();
  await page.getByRole("button", { name: "Yes, continue" }).click();
  await expect(runButton(page)).toBeVisible({ timeout: 20_000 });
  await expect(node(page, "Enlarge").locator("img")).toBeVisible();
  await node(page, "New look").getByRole("textbox", { name: "Text" }).fill("Make it a snowy scene");
  await runButton(page).click();
  await expect(page.getByRole("button", { name: "Yes, continue" })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: /^Stop/ }).click();
  await expect(page.getByText("Stopped.")).toBeVisible();
});

test("a failure is explained and does not stop the other branch", async ({ page }) => {
  await openTemplate(page, "Three prompts, one judge");
  await node(page, "With numbers").click({ position: { x: 100, y: 20 } });
  await page.getByRole("textbox", { name: "Role" }).fill("x");
  await page.evaluate(() => { const s = (window as unknown as { __editor: { getState: () => { change: (c: unknown[]) => void } } }).__editor.getState(); s.change([{ do: "add", id: "bad", type: "ai.text", title: "Broken", params: { prompt: "FAIL" }, x: 0, y: 900 }]); });
  await runButton(page).click();
  await expect(page.getByText("Finished, but one part failed.")).toBeVisible({ timeout: 25_000 });
  await expect(node(page, "Broken").getByRole("button", { name: "Fix with agent" })).toBeVisible();
});

test("versions: save, preview the difference, restore, undo", async ({ page }) => {
  await openTemplate(page, "Three prompts, one judge");
  await page.getByRole("button", { name: "Versions" }).click(); await page.getByRole("textbox", { name: "Version name" }).fill("Before the cut"); await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: /Before the cut/ })).toBeVisible();
  await node(page, "With a story").click({ position: { x: 100, y: 20 } }); await page.keyboard.press("Backspace");
  const cut = (await graph(page)).nodes.length; await saved(page);
  await page.getByRole("button", { name: "Versions" }).click(); await page.getByRole("button", { name: /Before the cut/ }).click();
  await expect(page.getByText(/Restoring means: 1 new/)).toBeVisible(); expect((await graph(page)).nodes).toHaveLength(cut);
  await page.getByRole("button", { name: "Restore" }).click(); expect((await graph(page)).nodes).toHaveLength(cut + 1);
});

test("compare two variants and keep one", async ({ page }) => {
  await openTemplate(page, "Three prompts, one judge");
  await node(page, "Pick the best").click({ position: { x: 100, y: 20 } });
  await page.getByRole("button", { name: "Compare" }).click();
  await page.getByRole("textbox", { name: "Prompt for variant 2" }).fill("Pick the shortest.");
  await page.getByRole("button", { name: "Run 2 variants" }).click();
  await expect(page.getByRole("button", { name: "Use this" })).toHaveCount(2, { timeout: 25_000 });
  await page.screenshot({ path: "test-results/compare.png" });
  await page.getByRole("button", { name: "Use this" }).nth(1).click();
  expect((await graph(page)).nodes.find((n) => n.id === "judge")!.params.prompt).toBe("Pick the shortest.");
});

test("publish, let a stranger run it on a phone, then remix it", async ({ page, browser }) => {
  await openTemplate(page, "Product photo to three ad posters");
  await page.getByRole("button", { name: "Publish" }).click();
  await page.getByRole("textbox", { name: "What does it do?" }).fill("Makes three posters.");
  await page.getByRole("dialog").getByRole("button", { name: "Publish", exact: true }).click();
  const link = await page.getByRole("textbox", { name: "App address" }).inputValue();
  const other = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), phone = await other.newPage(), errors = watch(phone);
  await phone.goto(link); await expect(phone.getByRole("heading", { name: "Product photo to three ad posters" })).toBeVisible();
  await expect(phone.getByText("Example result")).toBeVisible();
  expect(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await phone.getByRole("textbox", { name: "Brief" }).fill("A travel mug for cyclists");
  await phone.getByRole("button", { name: "Run", exact: true }).click();
  await expect(phone.getByRole("button", { name: "Run", exact: true })).toBeVisible({ timeout: 30_000 }); await expect(phone.getByText("Example result")).toHaveCount(0);
  await expect(phone.getByRole("img", { name: "Result" })).toHaveCount(3);
  await phone.screenshot({ path: "test-results/app-phone.png", fullPage: true });
  await phone.getByRole("button", { name: "Remix this" }).click(); await phone.waitForURL("**/w/**");
  expect(errors).toEqual([]); await other.close();
});

test("upload, find and use a file, and keep it private", async ({ page, browser }) => {
  await guest(page, "/assets");
  await page.getByLabel("Upload files").setInputFiles({ name: "sunset.png", mimeType: "image/png", buffer: await sharp({ create: { width: 300, height: 200, channels: 3, background: "#e07a3f" } }).png().toBuffer() });
  await expect(page.getByRole("button", { name: "Open sunset.png" })).toBeVisible();
  const src = await page.locator("figure img").first().getAttribute("src"), stranger = await browser.newContext();
  expect((await stranger.request.get(new URL(src!, page.url()).href)).status()).toBe(404); await stranger.close();
  await page.getByLabel("Upload files").setInputFiles({ name: "fake.png", mimeType: "image/png", buffer: Buffer.from("<svg onload=alert(1)></svg> not a picture") });
  await expect(page.getByText(/does not look like a real image/)).toBeVisible();
  await page.goto("/tools/enhance"); await page.getByRole("button", { name: "Choose from assets" }).click(); await page.getByRole("dialog").getByRole("button", { name: /sunset/ }).click();
  await page.getByRole("button", { name: "Enhance", exact: true }).click(); await expect(page.getByRole("img", { name: "Result" })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Open on canvas" }).click(); await page.waitForURL("**/w/**"); await expect(page.locator("[data-node]")).toHaveCount(3);
});

test("edits made offline are kept and saved later", async ({ page, context }) => {
  await openTemplate(page, "Three prompts, one judge");
  await context.setOffline(true);
  await node(page, "Task").getByRole("textbox", { name: "Text" }).fill("Written offline");
  await expect(page.getByText("Kept in this browser")).toBeVisible();
  await context.setOffline(false); await saved(page); await page.reload();
  await expect(node(page, "Task").getByRole("textbox", { name: "Text" })).toHaveValue("Written offline");
});

test("the tour page has its video, captions, chapters and link preview", async ({ page, request }) => {
  await page.goto("/watch"); await expect(page.getByRole("heading", { level: 1 })).toBeVisible(); await expect(page.getByRole("button", { name: /The agent builds it/ })).toBeVisible();
  const part = await request.get("/video/nodeloft-walkthrough.mp4", { headers: { range: "bytes=0-99" } }); expect(part.status()).toBe(206); expect(part.headers()["content-type"]).toBe("video/mp4");
  expect(await (await request.get("/video/captions.vtt")).text()).toMatch(/^WEBVTT/); expect(await page.locator('meta[property="og:video"]').getAttribute("content")).toMatch(/^https?:\/\/.+\/video\/nodeloft-walkthrough\.mp4$/);
});
