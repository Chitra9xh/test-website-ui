import { expect, test } from "@playwright/test";

test("belt renders and moves on scroll", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/");

  // ribbon path is non-empty
  await expect(page.locator(".belt-ribbon path").first()).toHaveAttribute("d", /^M.+Z$/);

  // first panel has a matrix3d, and it changes after scrolling
  const box = page.locator(".belt-panel").first();
  const read = () => box.evaluate((el) => (el as HTMLElement).style.transform);
  const before = await read();
  expect(before).toMatch(/^matrix3d\(/);

  await page.evaluate(() => window.scrollTo(0, 600));
  await expect.poll(read).not.toBe(before);

  expect(errors).toEqual([]);
});
