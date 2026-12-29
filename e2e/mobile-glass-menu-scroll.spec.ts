import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { seedShelf } from "./helpers/bookshelf";

test.use({
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 1,
  contextOptions: { reducedMotion: "reduce" },
});

const CHAPTER_COUNT = 40;

async function writeLongContentsBook(testInfo: TestInfo) {
  const files = unzipSync(await readFile("e2e/fixtures/test-book.epub"));
  const entries = Array.from(
    { length: CHAPTER_COUNT },
    (_, index) =>
      `<li><a href="chapter${index < CHAPTER_COUNT / 2 ? 1 : 2}.xhtml#part-${index + 1}">Part ${index + 1}</a></li>`,
  );
  files["OEBPS/nav.xhtml"] = strToU8(
    strFromU8(files["OEBPS/nav.xhtml"]).replace(
      /<ol>[\s\S]*<\/ol>/,
      `<ol>${entries.join("")}</ol>`,
    ),
  );
  const file = testInfo.outputPath("long-contents.epub");
  await writeFile(file, zipSync(files));
  return file;
}

async function openSubmenu(page: Page, file: string, name: string) {
  await page.addInitScript(() => localStorage.setItem("demo-onboarding", "complete"));
  await seedShelf(page, 1);
  await page.locator('input[type="file"][accept=".epub,.pdf"]').first().setInputFiles(file);
  await expect(page.locator("iframe").first()).toBeAttached();
  await page.getByRole("button", { name: "Reader menu" }).tap();
  await page.getByRole("menuitem", { name }).tap();
  const list = page.locator('[data-lg-menu-popup="submenu"] [data-lg-menu-list]').first();
  await expect(list).toBeVisible();
  await page.waitForTimeout(900);
  return list;
}

async function dragSlowly(page: Page, list: Locator, distance: number) {
  const box = (await list.boundingBox())!;
  const x = box.x + box.width / 2;
  const start = box.y + box.height / 2 - distance / 2;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x, y: start }],
  });
  await page.waitForTimeout(300);
  for (let step = 1; step <= 30; step++) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x, y: start + (distance * step) / 30 }],
    });
    await page.waitForTimeout(16);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

const scrollTop = (list: Locator) => list.evaluate((element) => element.scrollTop);

test("a slow drag scrolls a long table of contents", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const file = await writeLongContentsBook(testInfo);
  const list = await openSubmenu(page, file, "Table of Contents");
  await page.screenshot({ path: ".intent/artifacts/menu-scroll-contents-top.png" });
  await expect(list).toHaveAttribute("data-more", "below");

  await dragSlowly(page, list, -200);
  expect(await scrollTop(list)).toBeGreaterThan(120);
  await expect(list).toHaveAttribute("data-more", "both");
  await expect(list.locator("[data-highlighted]")).toHaveCount(0);
  await page.waitForTimeout(500);
  await page.screenshot({ path: ".intent/artifacts/menu-scroll-contents-middle.png" });

  await dragSlowly(page, list, 100);
  expect(await scrollTop(list)).toBeLessThan(150);

  await list.evaluate((element) => element.scrollTo(0, element.scrollHeight));
  await expect(list).toHaveAttribute("data-more", "above");
  await page.screenshot({ path: ".intent/artifacts/menu-scroll-contents-end.png" });
  await page.getByRole("menuitem", { name: `Part ${CHAPTER_COUNT}`, exact: true }).tap();
  await expect(page.getByRole("menu")).toHaveCount(0);
});

test("a slow drag scrolls formatting without changing a setting", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  const list = await openSubmenu(page, "e2e/fixtures/test-book.epub", "Formatting");
  await page.screenshot({ path: ".intent/artifacts/menu-scroll-formatting-top.png" });

  await dragSlowly(page, list, -160);
  expect(await scrollTop(list)).toBeGreaterThan(40);
  await expect(page.getByRole("menu")).toHaveCount(2);
  await expect(page.getByText("100%", { exact: true })).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: ".intent/artifacts/menu-scroll-formatting-end.png" });
  await page.getByRole("menuitem", { name: "Increase font size" }).tap();
  await expect(page.getByText("105%", { exact: true })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(1);
  await page.getByRole("menuitem", { name: "Formatting" }).tap();
  await expect(list).toHaveAttribute("data-more", "none");
  await page.waitForTimeout(900);
  await page.screenshot({ path: ".intent/artifacts/menu-scroll-formatting-tall.png" });
});
