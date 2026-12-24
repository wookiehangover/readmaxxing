import { test, expect, type Page, type TestInfo } from "@playwright/test";
import { resolve } from "node:path";
import { waitForAppHydration } from "./helpers/auth";

const LONG_EPUB = resolve("public/demo/the-great-gatsby.epub");
const TEST_PDF = resolve("e2e/fixtures/test-document.pdf");

async function openBook(page: Page, path: string) {
  await page.addInitScript(() => localStorage.setItem("demo-onboarding", "complete"));
  await page.goto("/library");
  await waitForAppHydration(page);
  await page.locator('input[type="file"][accept=".epub,.pdf"]').first().setInputFiles(path);
}

async function openContactSheet(page: Page) {
  await page.getByRole("button", { name: "Reader menu" }).click();
  await page.getByRole("menuitem", { name: "Contact sheet" }).click();
  const sheet = page.getByRole("region", { name: "Contact sheet" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("listbox", { name: "Pages" })).toBeFocused();
  return sheet;
}

async function capture(page: Page, testInfo: TestInfo, name: string) {
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path });
  await testInfo.attach(name, { path, contentType: "image/png" });
}

function readerFrame(page: Page) {
  return page.locator("[aria-label='Book surface'] iframe:not([aria-hidden])").first();
}

async function visibleReaderText(page: Page) {
  return readerFrame(page).evaluate((element) => {
    const document = (element as HTMLIFrameElement).contentDocument;
    if (!document) return "";
    const width = document.documentElement.clientWidth;
    return Array.from(document.querySelectorAll("h1, h2, h3, h4, p"))
      .filter((node) =>
        Array.from(node.getClientRects()).some((rect) => rect.right > 0 && rect.left < width),
      )
      .map((node) => node.textContent)
      .join(" ");
  });
}

async function waitForRenderedPages(page: Page) {
  await expect
    .poll(() =>
      page
        .getByRole("listbox", { name: "Pages" })
        .locator("iframe")
        .evaluateAll(
          (frames) =>
            frames.length > 0 &&
            frames.every((frame) => (frame as HTMLElement).style.visibility === "visible"),
        ),
    )
    .toBe(true);
}

async function pageCount(page: Page) {
  return Number(
    await page.getByRole("option").first().getAttribute("aria-setsize", { timeout: 5_000 }),
  );
}

async function waitForMeasuredBook(page: Page) {
  let previous = 0;
  await expect
    .poll(
      async () => {
        const count = await pageCount(page);
        const stable = count > 60 && count === previous;
        previous = count;
        return stable;
      },
      { intervals: [500] },
    )
    .toBe(true);
}

test("browses an EPUB by page and opens the chosen page", async ({ page }, testInfo) => {
  await openBook(page, LONG_EPUB);
  await expect(page.getByRole("button", { name: /current chapter/ })).toBeVisible();
  const sheet = await openContactSheet(page);
  await waitForMeasuredBook(page);
  await waitForRenderedPages(page);
  await capture(page, testInfo, "epub-open");

  const before = await visibleReaderText(page);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");
  await expect(sheet.locator("[aria-selected='true']")).not.toHaveAttribute("aria-current", "page");
  expect(await visibleReaderText(page)).toBe(before);

  await page.keyboard.press("End");
  await expect(sheet.locator("[aria-selected='true']")).toHaveAttribute(
    "aria-posinset",
    String(await pageCount(page)),
  );

  await sheet.getByRole("button", { name: "Jump to chapter" }).click();
  await page.getByRole("menuitem", { name: /^V\b/ }).first().click();
  await waitForRenderedPages(page);
  await capture(page, testInfo, "epub-chapter");
  await sheet.locator("[aria-selected='true']").click();
  await expect(sheet).toHaveCount(0);
  await expect
    .poll(() => visibleReaderText(page))
    .toContain("When I came home to West Egg that night");

  await openContactSheet(page);
  await waitForRenderedPages(page);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect
    .poll(() => visibleReaderText(page))
    .toContain("When I came home to West Egg that night");
});

test("shows PDF pages and opens the chosen page", async ({ page }, testInfo) => {
  await openBook(page, TEST_PDF);
  await expect(page.getByLabel("Book surface").getByText("1 / 2", { exact: true })).toBeVisible();
  const sheet = await openContactSheet(page);
  await expect(sheet.locator("canvas")).toHaveCount(2);
  await capture(page, testInfo, "pdf-open");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(sheet).toHaveCount(0);
  await expect(page.getByLabel("Book surface").getByText("2 / 2", { exact: true })).toBeVisible();
});
