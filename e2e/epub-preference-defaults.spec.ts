import { expect, test, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { waitForAppHydration } from "./helpers/auth";

const testBook = fileURLToPath(new URL("./fixtures/test-book.epub", import.meta.url));

async function setDefaultLayout(page: Page, layout: string) {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Reading", exact: true }).click();
  const layoutSelect = page.getByRole("combobox", { name: "Reader layout" });
  await layoutSelect.click();
  await page.getByRole("option", { name: layout, exact: true }).click();
  await expect(layoutSelect).toContainText(layout);
}

async function openFormattingMenu(page: Page) {
  await page.getByRole("button", { name: "Reader menu" }).first().click();
  await page.getByRole("menuitem", { name: "Formatting" }).hover();
}

function layoutOption(page: Page, layout: string) {
  return page.getByRole("menuitemradio", { name: layout, exact: true });
}

test("private EPUBs inherit layout changes until given an explicit layout", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("demo-onboarding", "complete"));
  await setDefaultLayout(page, "Single Page");
  await page.goto("/library");
  await waitForAppHydration(page);
  await page.locator('input[type="file"][accept=".epub,.pdf"]').first().setInputFiles(testBook);
  await expect(page).toHaveURL(/\/books\/[^/]+$/);
  const bookUrl = page.url();

  await openFormattingMenu(page);
  await expect(layoutOption(page, "Single Page")).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Increase font size" }).click();
  await expect(page.getByText("105%", { exact: true })).toBeVisible();

  await setDefaultLayout(page, "Continuous Scroll");
  await page.goto(bookUrl);
  await openFormattingMenu(page);
  await expect(layoutOption(page, "Continuous Scroll")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("105%", { exact: true })).toBeVisible();
  await layoutOption(page, "Two Page Spread").click();

  await setDefaultLayout(page, "Single Page");
  await page.goto(bookUrl);
  await openFormattingMenu(page);
  await expect(layoutOption(page, "Two Page Spread")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("105%", { exact: true })).toBeVisible();
});
