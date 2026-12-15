import { test, expect } from "@playwright/test";
import { TARGETS } from "../../src/colour.js";
import { SONGS, CAROLS } from "../../src/songs.js";

let errors;
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("/?halloween=0&christmas=0");   // Halloween (October) and Christmas (12 November to 6 January) have their own tests below
});
test.afterEach(() => expect(errors).toEqual([]));

const pot = (page, k) => page.locator(`.pot[data-k="${k}"]`);

async function pourRecipe(page, rec) {
  for (const [k, n] of Object.entries(rec)) for (let i = 0; i < n; i++) await pot(page, k).click();
}

async function wantedColour(page) {
  const label = await page.locator("#creature").getAttribute("aria-label");
  return TARGETS.find(t => label === `A monster who wants to be ${t.name}`);
}

test("opens on a monster waiting for a colour", async ({ page }) => {
  await expect(page).toHaveTitle("Paint Pots");
  await expect(page.locator(".pot")).toHaveCount(4);
  expect(await wantedColour(page)).toBeTruthy();
  await expect(page.locator("#bowl canvas")).toBeVisible();
});

test("free mix names the colour in the bowl", async ({ page }) => {
  await page.getByRole("button", { name: "Free mix" }).click();
  await expect(page.locator("#name")).toHaveText("Pick a paint!");
  await pot(page, "r").click();
  await expect(page.locator("#name")).toHaveText("red");
  await pot(page, "y").click();
  await expect(page.locator("#name")).toHaveText("orange");
  await page.getByRole("button", { name: "Empty the bowl" }).click();
  await expect(page.locator("#name")).toHaveText("Pick a paint!");
});

test("the hint appears after a few wrong drops", async ({ page }) => {
  const want = await wantedColour(page);
  const wrong = ["r", "y", "b", "w"].find(k => !(k in want.rec));
  for (let i = 0; i < 5; i++) await pot(page, wrong).click();
  await expect(page.locator("#hint .dot")).toHaveCount(Object.keys(want.rec).length);
});

// The theme chooser opens from the button in the top bar.
async function pickTheme(page, name) {
  await page.locator("#theme-btn").click();
  await page.getByRole("radio", { name }).click();
  await expect(page.locator("#theme-pop")).toBeHidden();
}
const themeRadio = (page, name) => page.getByRole("radio", { name, includeHidden: true });

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("painting five monsters starts a concert", async ({ page }) => {
    for (let n = 1; n <= 5; n++) {
      const want = await wantedColour(page);
      await pourRecipe(page, want.rec);
      if (n < 5) {
        await expect(page.locator("#shelf > div")).toHaveCount(n, { timeout: 8000 });
        await expect.poll(async () => (await wantedColour(page))?.name, { timeout: 8000 }).not.toBe(want.name);
      }
    }
    const concert = page.getByRole("dialog", { name: "Monster concert" });
    await expect(concert).toBeVisible({ timeout: 8000 });
    await expect(concert).toContainText(SONGS[0].name);
    await expect(concert.locator(".member")).toHaveCount(5);
    await expect(concert.locator(".lights, .sleigh, .prop")).toHaveCount(0);   // the Christmas stage is only for Christmas
    await concert.getByRole("button", { name: "End the concert" }).click();
    await expect(concert).toHaveCount(0, { timeout: 5000 });
    await expect(page.locator("#shelf > div")).toHaveCount(5);
  });
});

test.describe("at Halloween", () => {
  test("the monsters wear costumes", async ({ page }) => {
    await page.goto("/?halloween=1");
    await expect(page.locator("body")).toHaveClass(/halloween/);
    await expect(page.locator("#creature .costume")).toHaveCount(1);
    expect(await wantedColour(page)).toBeTruthy();
  });

  test("is on in October and off the rest of the year", async ({ page }) => {
    await page.clock.setFixedTime(new Date(2026, 9, 31, 18, 0));
    await page.goto("/");
    await expect(page.locator("#creature .costume")).toHaveCount(1);
    await page.clock.setFixedTime(new Date(2026, 10, 1, 9, 0));
    await page.reload();
    await expect(page.locator("body")).not.toHaveClass(/halloween/);
    await expect(page.locator("#creature .costume")).toHaveCount(0);
  });

  test("picking Halloween in the theme chooser turns it on at any time, and is remembered", async ({ page }) => {
    await page.clock.setFixedTime(new Date(2026, 4, 12, 10, 0));   // May
    await page.goto("/");
    await expect(themeRadio(page, "Auto")).toBeChecked();
    await expect(page.locator("#creature .costume")).toHaveCount(0);
    await pickTheme(page, "Halloween");
    await expect(page.locator("body")).toHaveClass(/halloween/);
    await expect(page.locator("#theme-btn .look-halloween")).toBeVisible();
    await expect(page.locator("#creature .costume")).toHaveCount(1);
    await page.reload();
    await expect(themeRadio(page, "Halloween")).toBeChecked();
    await pickTheme(page, "Everyday");
    await expect(page.locator("#creature .costume")).toHaveCount(0);
  });

  test("the theme chooser closes with a tap elsewhere or Esc, and fits on a small phone", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/");
    const pop = page.locator("#theme-pop");
    await page.locator("#theme-btn").click();
    await expect(pop).toBeVisible();
    const box = await pop.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(360);
    await page.keyboard.press("Escape");
    await expect(pop).toBeHidden();
    await page.locator("#theme-btn").click();
    await page.mouse.click(180, 400);
    await expect(pop).toBeHidden();
  });

  test("the top bar fits on a small phone", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/?halloween=1");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    const title = await page.locator("#title").boundingBox();
    expect(title.height).toBeLessThan(50);   // one line, not a stack of letters
  });

  test.describe("with reduced motion", () => {
    test.use({ reducedMotion: "reduce" });

    test("a painted monster keeps its costume on the shelf", async ({ page }) => {
      await page.goto("/?halloween=1");
      await pourRecipe(page, (await wantedColour(page)).rec);
      await expect(page.locator("#shelf > div")).toHaveCount(1, { timeout: 8000 });
      await expect(page.locator("#shelf .costume")).toHaveCount(1);
    });
  });
});

test.describe("at Christmas", () => {

  test("the monsters dress up for Christmas", async ({ page }) => {
    await page.goto("/?christmas=1");
    await expect(page.locator("body")).toHaveClass(/christmas/);
    await expect(page.locator("#creature .costume").first()).toBeAttached();
    expect(await wantedColour(page)).toBeTruthy();
  });

  test("is on from 12 November to 6 January", async ({ page }) => {
    await page.clock.setFixedTime(new Date(2026, 10, 11, 18, 0));   // Remembrance Day: not yet
    await page.goto("/");
    await expect(page.locator("body")).not.toHaveClass(/christmas/);
    await page.clock.setFixedTime(new Date(2026, 10, 12, 9, 0));
    await page.reload();
    await expect(page.locator("body")).toHaveClass(/christmas/);
    await page.clock.setFixedTime(new Date(2027, 0, 7, 9, 0));
    await page.reload();
    await expect(page.locator("body")).not.toHaveClass(/christmas/);
    await expect(page.locator("#creature .costume")).toHaveCount(0);
  });

  test("the theme chooser picks one theme at a time, is remembered, and Auto goes back to the date", async ({ page }) => {
    await page.clock.setFixedTime(new Date(2026, 9, 20, 10, 0));   // October: Halloween by the date
    await page.goto("/");
    await expect(page.locator("body")).toHaveClass(/halloween/);
    await pickTheme(page, "Christmas");
    await expect(page.locator("body")).toHaveClass(/christmas/);
    await expect(page.locator("body")).not.toHaveClass(/halloween/);
    await page.reload();
    await expect(themeRadio(page, "Christmas")).toBeChecked();
    await pickTheme(page, "Everyday");
    await expect(page.locator("#creature .costume")).toHaveCount(0);
    await pickTheme(page, "Auto");
    await expect(page.locator("body")).toHaveClass(/halloween/);
  });

  test("the top bar fits on a small phone", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/?christmas=1");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    const title = await page.locator("#title").boundingBox();
    expect(title.height).toBeLessThan(50);
  });

  test.describe("with reduced motion", () => {
    test.use({ reducedMotion: "reduce" });

    test("the concert plays a Christmas carol", async ({ page }) => {
      await page.goto("/?christmas=1");
      for (let n = 1; n <= 5; n++) {
        const want = await wantedColour(page);
        await pourRecipe(page, want.rec);
        if (n < 5) {
          await expect(page.locator("#shelf > div")).toHaveCount(n, { timeout: 8000 });
          await expect.poll(async () => (await wantedColour(page))?.name, { timeout: 8000 }).not.toBe(want.name);
        }
      }
      const concert = page.getByRole("dialog", { name: "Monster concert" });
      await expect(concert).toBeVisible({ timeout: 8000 });
      await expect(concert).toContainText("Christmas Monster Concert!");
      await expect(concert.locator(".song-name")).toHaveText(CAROLS[0].name);
      await expect(concert).toHaveClass(/xmas/);
      await expect(concert.locator(".lights i")).toHaveCount(16);
      await expect(concert.locator(".prop")).toHaveCount(2);
      await expect(concert.locator(".sleigh")).toBeAttached();
      await expect(concert.locator(".ring")).toHaveCount(2);   // handbells instead of the trumpet
      await concert.getByRole("button", { name: "End the concert" }).click();
      await expect(concert).toHaveCount(0, { timeout: 5000 });
    });
  });
});

test("the page has an icon, and its theme colour follows the theme", async ({ page }) => {
  await page.goto("/?christmas=0&halloween=0");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#dcefe6");
  expect((await page.request.get("/favicon.svg")).ok()).toBe(true);
  await page.goto("/?halloween=1");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#2d2347");
  await page.goto("/?christmas=1");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#1f3a63");
});
