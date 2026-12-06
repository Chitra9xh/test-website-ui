import { expect, test, type Page } from "@playwright/test";

const SECTIONS = ["design", "build", "ship"];

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

const rail = (page: Page) => page.getByRole("navigation", { name: "Sections" });
const item = (page: Page, id: string) => page.locator(`.belt-nav-item[data-section="${id}"]`);
const hud = (page: Page) => page.locator("#hud");

test("the nav is a real <nav> with one button per section and an active dot", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");
  await expect(rail(page)).toBeVisible();
  await expect(rail(page).getByRole("button")).toHaveCount(3);
  await expect(page.locator(".belt-nav-dot")).toBeVisible();
  await expect(item(page, "design")).toHaveAttribute("aria-current", "true");
  expect(errors).toEqual([]);
});

test("clicking a nav item scrolls to its section and updates the hash", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");

  for (const id of ["build", "ship", "design"]) {
    await item(page, id).click();
    await expect(hud(page)).toContainText(`active ${id} ·`);
    await expect(item(page, id)).toHaveAttribute("aria-current", "true");
    expect(new URL(page.url()).hash).toBe(`#${id}`);
  }
  // exactly one item is current
  await expect(page.locator('.belt-nav-item[aria-current="true"]')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("a hash deep link focuses the section or panel on load", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/#ship");
  await expect(hud(page)).toContainText("active ship ·");
  await expect(item(page, "ship")).toHaveAttribute("aria-current", "true");

  await page.goto("/#build-2");
  await expect(hud(page)).toContainText("active build-2 ·");
  await expect(item(page, "build")).toHaveAttribute("aria-current", "true");
  expect(errors).toEqual([]);
});

test("changing the hash scrolls the belt", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    location.hash = "#build";
  });
  await expect(hud(page)).toContainText("active build ·");
});

test("keyboard: arrow keys reach every nav item, Enter activates", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");
  await item(page, "design").focus();

  const seen: string[] = ["design"];
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press("ArrowDown");
    seen.push(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.section ?? ""));
  }
  expect(seen).toEqual(SECTIONS);

  // End / Home / wrap-around
  await page.keyboard.press("ArrowDown");
  expect(await page.evaluate(() => (document.activeElement as HTMLElement).dataset.section)).toBe("design");
  await page.keyboard.press("End");
  expect(await page.evaluate(() => (document.activeElement as HTMLElement).dataset.section)).toBe("ship");

  await page.keyboard.press("Enter");
  await expect(hud(page)).toContainText("active ship ·");
  expect(errors).toEqual([]);
});

test("keyboard: Tab reaches the nav and the skip link works", async ({ page, browserName }) => {
  // Safari on macOS does not Tab to buttons unless "full keyboard access" is on, so skip it there.
  test.skip(browserName === "webkit", "WebKit Tab order skips buttons by default on macOS");
  await page.goto("/");

  await page.keyboard.press("Tab");
  await expect(page.locator(".skip-link")).toBeFocused();

  const reached = new Set<string>();
  for (let i = 0; i < 25 && reached.size < SECTIONS.length; i++) {
    await page.keyboard.press("Tab");
    const id = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      return el?.classList.contains("belt-nav-item") ? (el.dataset.section ?? "") : "";
    });
    if (id) reached.add(id);
  }
  expect([...reached].sort()).toEqual([...SECTIONS].sort());
});

test("focusing a panel link brings that panel to the focus point", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");
  const link = page.locator('[data-panel="design-3"] a');
  await expect(link).toBeVisible();
  await link.focus();
  await expect(hud(page)).toContainText("active design-3 ·");
  expect(errors).toEqual([]);
});

test("desktop: the dot and the pips sit to the right of the labels, and the connector starts right of the label too", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");
  await expect(page.locator(".belt-nav-dot")).toBeVisible();
  await page.waitForTimeout(600); // the dot is a spring
  const geo = await page.evaluate(() => {
    const labelRight = (id: string) => document.querySelector(`.belt-nav-item[data-section="${id}"] .belt-nav-label`)!.getBoundingClientRect().right;
    const dot = document.querySelector(".belt-nav-dot")!.getBoundingClientRect();
    const items = Array.from(document.querySelectorAll(".belt-nav-item")).map((e) => e.getBoundingClientRect());
    const path = document.querySelector(".belt-nav-connector path")?.getAttribute("d") ?? "";
    return {
      dotLeft: dot.left,
      dotRight: dot.right,
      labelRight: labelRight("design"),
      widths: items.map((r) => Math.round(r.width)),
      itemRight: items[0]!.right,
      connectorStartX: parseFloat(path.replace(/^M\s*/, "")),
    };
  });
  expect(geo.dotLeft).toBeGreaterThan(geo.labelRight);
  expect(geo.dotRight).toBeLessThanOrEqual(geo.itemRight);
  expect(geo.widths).toEqual([168, 168, 168]);
  expect(geo.connectorStartX).toBeGreaterThan(geo.labelRight);
  expect(errors).toEqual([]);
});

test("narrow: the dot stays inside the 28 px hit area of its item", async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 500, height: 800 });
  await page.goto("/");
  await expect(page.locator(".belt-nav-dot")).toBeVisible();
  await page.waitForTimeout(600);
  const geo = await page.evaluate(() => {
    const it = document.querySelector('.belt-nav-item[data-section="design"]')!.getBoundingClientRect();
    const dot = document.querySelector(".belt-nav-dot")!.getBoundingClientRect();
    return { itemLeft: it.left, itemRight: it.right, width: Math.round(it.width), dotLeft: dot.left, dotRight: dot.right };
  });
  expect(geo.width).toBe(28);
  expect(geo.dotLeft).toBeGreaterThanOrEqual(geo.itemLeft - 0.5);
  expect(geo.dotRight).toBeLessThanOrEqual(geo.itemRight + 0.5);
  expect(errors).toEqual([]);
});
