import { expect, test, type Page } from "@playwright/test";

type BeltWin = {
  belt: {
    setTier(t: string): void;
    scrollToItem(id: string, o?: { instant?: boolean }): void;
    getTiming(): { frames: number; lastMs: number; avgMs: number; maxMs: number };
    resetTiming(): void;
    destroy(): void;
  };
};

/** Layer update time per frame (ms) that the guard allows. A regression guard, not a benchmark. */
const MAX_AVG_LAYER_MS = 16;

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

const setTier = (page: Page, tier: string) => page.evaluate((t) => (window as unknown as BeltWin).belt.setTier(t), tier);

/** Number of pixels with any alpha in the canvas. 0 means the canvas is blank. */
const inkPixels = (page: Page, selector: string) =>
  page.evaluate((sel) => {
    const c = document.querySelector(sel) as HTMLCanvasElement | null;
    const g = c?.getContext("2d");
    if (!c || !g || c.width === 0 || c.height === 0) return -1;
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i]! > 0) n++;
    return n;
  }, selector);

const dataUrl = (page: Page, selector: string) =>
  page.evaluate((sel) => (document.querySelector(sel) as HTMLCanvasElement | null)?.toDataURL() ?? "", selector);

async function focusItem(page: Page, id: string) {
  await page.evaluate((target) => (window as unknown as BeltWin).belt.scrollToItem(target), id);
  await expect(page.locator("#hud")).toContainText(new RegExp(`active ${id} ·`));
}

test("grid and node canvases draw non-blank pixels on high", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");
  await expect(page.locator(".belt-grid canvas")).toHaveCount(1);
  await expect(page.locator(".belt-nodes canvas")).toHaveCount(1);
  await expect.poll(() => inkPixels(page, ".belt-grid canvas")).toBeGreaterThan(500);
  await expect.poll(() => inkPixels(page, ".belt-nodes canvas")).toBeGreaterThan(500);
  await expect(page.locator(".belt-decor path").first()).toBeAttached();
  expect(errors).toEqual([]);
});

test("belt.setTier switches the modules: canvas on high and mid, absent on low, nothing on static", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");
  await expect(page.locator(".belt-grid canvas")).toHaveCount(1);

  // mid: coarse static grid and node snapshot are drawn, decor stays
  await setTier(page, "mid");
  await expect(page.locator("#hud")).toContainText("tier mid");
  await expect(page.locator(".belt-grid canvas")).toHaveCount(1);
  await expect(page.locator(".belt-nodes canvas")).toHaveCount(1);
  await expect.poll(() => inkPixels(page, ".belt-grid canvas")).toBeGreaterThan(200);
  await expect.poll(() => inkPixels(page, ".belt-nodes canvas")).toBeGreaterThan(200);
  await expect(page.locator(".belt-decor-torus")).toHaveAttribute("display", "inline");

  // low: no canvas at all, a CSS glow instead, static arcs only
  await setTier(page, "low");
  await expect(page.locator("#hud")).toContainText("tier low");
  await expect(page.locator(".belt-grid canvas")).toHaveCount(0);
  await expect(page.locator(".belt-nodes canvas")).toHaveCount(0);
  await expect(page.locator(".belt-grid-glow")).toHaveCSS("display", "block");
  await expect(page.locator(".belt-nodes")).toHaveCSS("display", "none");
  await expect(page.locator(".belt-decor-arcs")).toBeAttached();
  await expect(page.locator(".belt-decor-torus")).toHaveAttribute("display", "none");
  await expect(page.locator(".belt-decor-ills")).toHaveAttribute("display", "none");

  // static: nothing
  await setTier(page, "static");
  await expect(page.locator("#hud")).toContainText("tier static");
  await expect(page.locator(".belt-grid")).toHaveCSS("display", "none");
  await expect(page.locator(".belt-nodes")).toHaveCSS("display", "none");
  await expect(page.locator(".belt-decor")).toHaveCSS("display", "none");
  await expect(page.locator(".belt-grid canvas")).toHaveCount(0);
  await expect(page.locator(".belt-nodes canvas")).toHaveCount(0);

  // and back to high
  await setTier(page, "high");
  await expect(page.locator("#hud")).toContainText("tier high");
  await expect(page.locator(".belt-grid canvas")).toHaveCount(1);
  await expect(page.locator(".belt-nodes canvas")).toHaveCount(1);
  await expect.poll(() => inkPixels(page, ".belt-grid canvas")).toBeGreaterThan(500);
  await expect.poll(() => inkPixels(page, ".belt-nodes canvas")).toBeGreaterThan(500);
  await expect(page.locator(".belt-decor-torus")).toHaveAttribute("display", "inline");
  expect(errors).toEqual([]);
});

test("the demo tier buttons call setTier", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('[data-tier="high"]')).toHaveAttribute("aria-pressed", "true");
  await page.locator('[data-tier="low"]').click();
  await expect(page.locator("#hud")).toContainText("tier low");
  await expect(page.locator('[data-tier="low"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('[data-tier="high"]')).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".belt-grid canvas")).toHaveCount(0);
});

test("the grid redraws when the pointer moves (high)", async ({ page }) => {
  await page.goto("/");
  await expect.poll(() => inkPixels(page, ".belt-grid canvas")).toBeGreaterThan(500);
  await page.mouse.move(100, 100);
  await page.waitForTimeout(600);
  const before = await dataUrl(page, ".belt-grid canvas");
  await page.mouse.move(640, 360, { steps: 12 });
  await expect.poll(() => dataUrl(page, ".belt-grid canvas")).not.toBe(before);
});

test("decor illustrations crossfade with the active section", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");
  const ill = (id: string) => page.locator(`.belt-decor-ill[data-section="${id}"]`);

  await focusItem(page, "design");
  await expect(ill("design")).toHaveAttribute("opacity", "1");
  await expect(ill("ship")).toHaveAttribute("opacity", "0");

  await focusItem(page, "ship");
  await expect(ill("ship")).toHaveAttribute("opacity", "1");
  await expect(ill("design")).toHaveAttribute("opacity", "0");
  await expect(ill("design")).toHaveAttribute("visibility", "hidden");

  // each illustration carries dimension labels as real SVG text
  await expect(ill("ship").locator("text").first()).toContainText(/\d+(\.\d+)? m/);
  expect(errors).toEqual([]);
});

test("destroy removes every atmosphere layer and listener without errors", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");
  await expect(page.locator(".belt-grid")).toHaveCount(1);
  await page.evaluate(() => (window as unknown as BeltWin).belt.destroy());
  await expect(page.locator(".belt-grid")).toHaveCount(0);
  await expect(page.locator(".belt-nodes")).toHaveCount(0);
  await expect(page.locator(".belt-decor")).toHaveCount(0);
  // pointer and touch listeners are gone: moving the mouse must not throw
  await page.mouse.move(300, 300, { steps: 5 });
  expect(errors).toEqual([]);
});

test("per-frame layer update time stays under the budget", async ({ page }, info) => {
  const errors = watchErrors(page);
  await page.goto("/?debug");
  await expect(page.locator(".belt-grid canvas")).toHaveCount(1);
  await page.evaluate(() => (window as unknown as BeltWin).belt.resetTiming());

  // scroll through the belt while the pointer moves, so every layer has work to do
  for (let i = 0; i <= 30; i++) {
    await page.evaluate((y) => window.scrollTo(0, y), i * 120);
    await page.mouse.move(200 + i * 30, 150 + (i % 5) * 80);
    await page.waitForTimeout(50);
  }
  const t = await page.evaluate(() => (window as unknown as BeltWin).belt.getTiming());
  const line = `layer update avg ${t.avgMs.toFixed(2)} ms, max ${t.maxMs.toFixed(2)} ms over ${t.frames} frames`;
  console.log(`[${info.project.name}] ${line}`);
  info.annotations.push({ type: "layer-timing", description: line });

  expect(t.frames).toBeGreaterThan(30);
  expect(t.avgMs).toBeLessThan(MAX_AVG_LAYER_MS);
  await expect(page.locator("#hud")).toContainText(/layers \d+\.\d ms/);
  expect(errors).toEqual([]);
});
