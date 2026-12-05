import { expect, test, type Page } from "@playwright/test";

const SECTIONS = ["design", "build", "ship"];
const VIDEO_PANELS = ["design-1", "build-2", "ship-2"];

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

async function focusItem(page: Page, id: string) {
  await page.evaluate((target) => (window as unknown as { belt: { scrollToItem(id: string): void } }).belt.scrollToItem(target), id);
  await expect(page.locator("#hud")).toContainText(new RegExp(`active ${id} ·`));
}

test("three sections render, each with a title, a ruler and a callout on its panels", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");

  await expect(page.locator(".belt-title")).toHaveCount(3);
  await expect(page.locator(".belt-panel")).toHaveCount(8);
  await expect(page.locator(".belt-ruler .belt-ruler-tick text").first()).toBeAttached();
  await expect(page.locator(".belt-ruler .belt-ruler-name")).toHaveCount(6);

  for (const id of SECTIONS) {
    await focusItem(page, id);
    const title = page.locator(`.belt-title[data-section="${id}"]`);
    await expect(title).toHaveCSS("visibility", "visible");
    await expect(title).toHaveCSS("opacity", "1");
    expect(await title.evaluate((el) => (el as HTMLElement).style.transform)).toMatch(/^matrix3d\(/);
    await expect(page.locator(".belt-callout")).toHaveAttribute("visibility", "hidden");
  }

  await focusItem(page, "build-1");
  await expect(page.locator(".belt-callout")).toHaveAttribute("visibility", "visible");
  expect(errors).toEqual([]);
});

test("only the focused panel plays a video, and never more than one", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");
  const playing = page.locator('.belt-panel[data-playing="true"]');

  for (const id of VIDEO_PANELS) {
    await focusItem(page, id);
    await expect(playing).toHaveCount(1);
    await expect(playing).toHaveAttribute("data-panel", id);
  }

  // A poster panel and a title are focused: nothing plays.
  await focusItem(page, "build-1");
  await expect(playing).toHaveCount(0);
  await focusItem(page, "ship");
  await expect(playing).toHaveCount(0);

  expect(errors).toEqual([]);
});
