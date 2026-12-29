import { expect, test, type Page } from "@playwright/test";
import { resolve } from "node:path";
import { seedShelf, TEST_EPUB } from "./helpers/bookshelf";

const TEST_PDF = resolve("e2e/fixtures/test-document.pdf");

test.use({
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 1,
  contextOptions: { reducedMotion: "reduce" },
});

async function capture(page: Page, name: string) {
  await page.waitForTimeout(900);
  await page.screenshot({ path: `.intent/artifacts/mobile-glass-${name}.png` });
}

async function closeMenu(page: Page) {
  await page.touchscreen.tap(12, 600);
  await expect(page.getByRole("menu")).toHaveCount(0);
}

async function openShelf(page: Page, width: number) {
  await page.setViewportSize({ width, height: 760 });
  await page.addInitScript(() => localStorage.setItem("demo-onboarding", "complete"));
  await seedShelf(page, 12);
}

async function openBook(page: Page, file: string) {
  await page.locator('input[type="file"][accept=".epub,.pdf"]').first().setInputFiles(file);
  await expect(page.getByTestId("mobile-reading-tabs")).toBeVisible();
}

for (const width of [320, 390]) {
  test(`glass tabs and menus drive the library at ${width}px`, async ({ page }) => {
    await openShelf(page, width);

    const appTabs = page.getByRole("tablist", { name: "Library sections" });
    await page.locator(".bookshelf-book").last().scrollIntoViewIfNeeded();
    await page.locator(".bookshelf").evaluate((shelf) => shelf.scrollTo(0, shelf.scrollHeight));
    const lastBook = (await page.locator(".bookshelf-book").last().boundingBox())!;
    expect(lastBook.y + lastBook.height).toBeLessThan((await appTabs.boundingBox())!.y);
    await capture(page, `${width}-library-end`);

    await appTabs.getByRole("tab", { name: "Settings" }).tap();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(appTabs.getByRole("tab", { name: "Settings" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await page.getByRole("button", { name: "More settings actions" }).tap();
    await page.getByRole("menuitem", { name: "About" }).tap();
    await expect(page).toHaveURL(/\/about$/);
    await page.goto("/settings");
    await appTabs.getByRole("tab", { name: "Library" }).tap();
    await expect(page).toHaveURL(/\/library$/);

    const fileChooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "More library actions" }).tap();
    await page.getByRole("menuitem", { name: "Upload book" }).tap();
    await fileChooser;
  });

  test(`glass menu formats the book at ${width}px`, async ({ page }) => {
    await openShelf(page, width);
    await openBook(page, TEST_EPUB);
    const menuButton = page.getByRole("button", { name: "Reader menu" });
    await expect(page.locator("iframe").first()).toBeAttached();
    await menuButton.tap();
    await page.getByRole("menuitem", { name: "Formatting" }).tap();
    await page.getByRole("menuitem", { name: "Increase font size" }).tap();
    await expect(page.getByText("105%", { exact: true })).toBeVisible();
    await page.getByRole("menuitemradio", { name: "Continuous Scroll" }).tap();
    await expect(page.getByRole("menuitemradio", { name: "Continuous Scroll" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await page.getByRole("menuitem", { name: /^Font:/ }).tap();
    await page.getByRole("menuitemradio", { name: "Inter", exact: true }).tap();
    await capture(page, `${width}-font-menu`);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
  });

  test(`glass tabs and contents move around the book at ${width}px`, async ({ page }) => {
    await openShelf(page, width);
    await openBook(page, TEST_EPUB);
    const readerTabs = page.getByRole("tablist", { name: "Reading sections" });
    const menuButton = page.getByRole("button", { name: "Reader menu" });
    await expect(page.locator("iframe").first()).toBeAttached();

    await menuButton.tap();
    await page.getByRole("menuitem", { name: "Table of Contents" }).tap();
    await capture(page, `${width}-contents-menu`);
    await page
      .getByRole("menuitem", { name: /Chapter 2/ })
      .first()
      .tap();
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(page.getByTestId("mobile-reading-tabs")).toContainText("Chapter 2");

    await readerTabs.getByRole("tab", { name: "Notes" }).tap();
    const editor = page.locator(".tiptap").first();
    await editor.tap();
    await editor.fill(Array.from({ length: 40 }, (_, line) => `Note line ${line}`).join("\n"));
    await capture(page, `${width}-notes`);

    await menuButton.tap();
    await page.getByRole("menuitem", { name: "Details" }).tap();
    await expect(readerTabs.locator('[aria-selected="true"]')).toHaveCount(0);
    await capture(page, `${width}-details`);
    await menuButton.tap();
    await closeMenu(page);
    await menuButton.tap();
    await page.getByRole("menuitem", { name: "Library" }).tap();
    await expect(page).toHaveURL(/\/library$/);

    await openBook(page, TEST_PDF);
    await expect(page.getByTestId("pdf-container")).toBeVisible();
    await capture(page, `${width}-pdf`);
  });
}
