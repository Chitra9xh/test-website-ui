import { expect, test, type Page } from "@playwright/test";

type BeltWin = { belt: { setTier(t: string): void } };

/** Every kind of gradient the page could use, collected from CSS, the DOM, SVG and canvas calls. */
async function findGradients(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const hits: string[] = [];
    const bad = (v: string) => /gradient/i.test(v);
    for (const sheet of Array.from(document.styleSheets)) {
      let rules: CSSRuleList | null = null;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      for (const r of Array.from(rules)) if (bad(r.cssText)) hits.push(`css: ${r.cssText.slice(0, 80)}`);
    }
    for (const el of Array.from(document.querySelectorAll("*"))) {
      if (el.localName.toLowerCase().includes("gradient")) hits.push(`svg element: ${el.localName}`);
      const style = el.getAttribute("style");
      if (style && bad(style)) hits.push(`inline style on <${el.localName}>`);
      const cs = getComputedStyle(el);
      if (bad(cs.backgroundImage) || bad(cs.borderImageSource) || bad(cs.maskImage || "")) hits.push(`computed background on <${el.localName} class="${el.getAttribute("class") ?? ""}">`);
      if (/blur/i.test(cs.filter) || /blur/i.test(cs.getPropertyValue("backdrop-filter"))) hits.push(`blur filter on <${el.localName}>`);
    }
    const calls = (window as unknown as { __gradientCalls?: string[] }).__gradientCalls ?? [];
    for (const c of calls) hits.push(`canvas: ${c}`);
    return hits;
  });
}

test("no gradient is used anywhere, on any tier", async ({ page, request }) => {
  await page.addInitScript(() => {
    const calls: string[] = [];
    (window as unknown as { __gradientCalls: string[] }).__gradientCalls = calls;
    const proto = CanvasRenderingContext2D.prototype as unknown as Record<string, unknown>;
    for (const name of ["createLinearGradient", "createRadialGradient", "createConicGradient"]) {
      const orig = proto[name];
      if (typeof orig !== "function") continue;
      proto[name] = function (this: unknown, ...args: unknown[]) {
        calls.push(name);
        return (orig as (...a: unknown[]) => unknown).apply(this, args);
      };
    }
  });
  await page.goto("/");

  // the served stylesheet text itself
  const css = await request.get("/src/style.css");
  expect(await css.text()).not.toMatch(/gradient/i);

  for (const tier of ["high", "mid", "low", "static", "high"]) {
    await page.evaluate((t) => (window as unknown as BeltWin).belt.setTier(t), tier);
    await expect(page.locator("#hud")).toContainText(`tier ${tier}`);
    for (const y of [0, 900, 2400]) {
      await page.evaluate((top) => window.scrollTo(0, top), y);
      await page.mouse.move(300 + y / 10, 260);
      await page.waitForTimeout(120);
      expect(await findGradients(page), `tier ${tier}, scroll ${y}`).toEqual([]);
    }
  }
});

test("the belt is flat: one opaque solid path per visible section band", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => window.scrollTo(0, 2400));
  const bands = page.locator(".belt-ribbon > path[fill]");
  await expect.poll(() => bands.count()).toBeGreaterThanOrEqual(2);
  const fills = await bands.evaluateAll((els) => els.filter((e) => e.getAttribute("display") !== "none").map((e) => e.getAttribute("fill") ?? ""));
  for (const fill of fills) expect(fill).toMatch(/^#[0-9a-f]{6}$/i);
  expect(new Set(fills).size).toBe(fills.length);
  await expect(page.locator(".belt-ribbon [opacity], .belt-ribbon [fill-opacity], .belt-ribbon [stroke-opacity]")).toHaveCount(0);
});
