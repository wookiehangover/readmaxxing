import { resolve } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  bookPageReading,
  notesReading,
  otherBookReading,
  pdfPageReading,
  photographBookPage,
  photographNotes,
} from "./helpers/page-photos";
import { installReviewFixture } from "./helpers/review";

test.use({ serviceWorkers: "block" });

const GATSBY = resolve("public/demo/the-great-gatsby.epub");

async function openGatsby(page: Page) {
  await page.goto("/library");
  await page.locator('input[type="file"][accept=".epub,.pdf"]').first().setInputFiles(GATSBY);
  await expect(page.getByRole("button", { name: "Reader menu", exact: true })).toBeVisible();
}

async function openPrintedPages(page: Page) {
  await page.getByRole("button", { name: "Reader menu", exact: true }).click();
  await page.getByRole("menuitem", { name: "Printed pages", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Printed pages" })).toBeVisible();
}

function storedPhotoCount(page: Page) {
  return page.evaluate(
    () =>
      new Promise<number>((resolveCount, reject) => {
        const open = indexedDB.open("ebook-reader-page-photos");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const count = open.result.transaction("photos").objectStore("photos").count();
          count.onerror = () => reject(count.error);
          count.onsuccess = () => {
            open.result.close();
            resolveCount(count.result);
          };
        };
      }),
  );
}

function capture(page: Page, name: string) {
  return page.screenshot({
    path: `.intent/artifacts/page-photos/${name}.png`,
    animations: "disabled",
  });
}

for (const mobile of [false, true]) {
  const size = mobile ? "mobile" : "desktop";
  test(`photos become notebook entries tied to the book, ${size}`, async ({ page }) => {
    await page.setViewportSize(
      mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 },
    );
    await page.emulateMedia({ colorScheme: mobile ? "dark" : "light" });
    await installReviewFixture(page);
    const uploads: string[] = [];
    await page.route("**/api/page-photos/*", (route) => {
      if (route.request().method() === "PUT") uploads.push(route.request().url());
      return route.fulfill({ json: { ok: true } });
    });
    const responses = [
      { json: bookPageReading },
      { json: notesReading },
      { status: 502, json: { error: "Unavailable" } },
      { json: otherBookReading },
    ];
    await page.route("**/api/page-photos/read", (route) => route.fulfill(responses.shift()!));
    const bookPage = await photographBookPage(page);
    const notes = await photographNotes(page);

    await openGatsby(page);
    await page.getByRole("tab", { name: "Notes", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Add to notebook" });
    const cards = dialog.getByTestId("photo-import-card");
    const addPhoto = async (button: Locator, name: string, buffer: Buffer) => {
      const chooser = page.waitForEvent("filechooser");
      await button.click();
      await (await chooser).setFiles({ name, mimeType: "image/jpeg", buffer });
    };
    await expect(page.getByRole("button", { name: "Add photos", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Reader menu", exact: true }).click();
    await page.getByRole("menuitem", { name: "Actions", exact: true }).click();
    await addPhoto(
      page.getByRole("menuitem", { name: "Add photos", exact: true }),
      "page-2.jpg",
      bookPage,
    );
    await expect(cards.nth(0).getByText("Reserving judgements is a matter")).toBeVisible();
    await addPhoto(
      dialog.getByRole("button", { name: "More photos", exact: true }),
      "notes.jpg",
      notes,
    );
    await expect(
      cards.nth(1).getByRole("textbox", { name: "Notes from this photo" }),
    ).toBeVisible();
    await addPhoto(
      dialog.getByRole("button", { name: "More photos", exact: true }),
      "other-book.jpg",
      bookPage,
    );
    await expect(cards.nth(2).getByRole("alert")).toBeVisible();
    await expect(cards.nth(0).getByText("Not found in the book", { exact: false })).toHaveCount(0);
    await expect(cards.nth(0).getByLabel("Printed page")).toHaveValue("2");
    await expect(cards.nth(1).getByRole("textbox", { name: "Notes from this photo" })).toHaveValue(
      /green light/,
    );
    await capture(page, `review-${size}`);
    await cards.nth(2).getByRole("button", { name: "Try again" }).click();
    await expect(cards.nth(2).getByText("This page was not found in the book.")).toBeVisible();
    await cards.nth(2).scrollIntoViewIfNeeded();
    await capture(page, `review-not-found-${size}`);
    await cards.nth(2).getByRole("button", { name: "Remove other-book.jpg" }).click();
    await dialog.getByRole("button", { name: "Add to notebook", exact: true }).click();
    await expect(dialog).toBeHidden();

    const editor = page.locator(".ProseMirror:visible").first();
    await expect(editor.getByRole("button", { name: "Open photo, Printed page 2" })).toBeVisible();
    await expect(editor.getByText("Reserving judgements is a matter")).toBeVisible();
    await expect(editor.getByText("but he judges everyone!")).toBeVisible();
    await expect(editor.getByText("green light = hope or distance?")).toBeVisible();
    await capture(page, `notebook-${size}`);

    await editor.getByRole("button", { name: "Open photo, Printed page 2" }).click();
    const viewer = page.getByRole("dialog", { name: "Printed page 2" });
    await expect(viewer.getByRole("img", { name: "Printed page 2" })).toBeVisible();
    await capture(page, `viewer-${size}`);
    await viewer.getByRole("button", { name: "Go to page" }).click();
    await expect(viewer).toBeHidden();
    const surface = page
      .locator('[aria-label="Book surface"] iframe')
      .first()
      .contentFrame()
      .locator("body");
    await expect(surface).toContainText("In my younger and more vulnerable years");
    if (mobile) {
      await openPrintedPages(page);
      await expect(page.getByLabel("This page is printed page")).toHaveValue("1");
    } else {
      await expect(
        page.getByRole("button", { name: "Open your photo of this page" }),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: /· Printed / })).toBeVisible();
    }
    await capture(page, `reading-${size}`);
    if (mobile) await page.keyboard.press("Escape");
    await expect.poll(() => uploads.length).toBe(2);

    await page.getByRole("button", { name: "Reader menu", exact: true }).click();
    await page.getByRole("menuitem", { name: "Details", exact: true }).click();
    const photos = page.getByRole("region", { name: "Photos" });
    await photos.scrollIntoViewIfNeeded();
    await expect(photos.getByRole("button")).toHaveCount(2);
    await capture(page, `details-${size}`);

    await photos.getByRole("button", { name: "Open photo, Printed page 2" }).click();
    await viewer.getByRole("button", { name: "Delete photo" }).click();
    await page.keyboard.press("Escape");
    await expect(photos.getByRole("button")).toHaveCount(1);
    await page.getByRole("tab", { name: "Notes", exact: true }).click();
    await expect(editor.getByText("Reserving judgements is a matter")).toBeVisible();
    await expect(editor.getByRole("button", { name: /Open photo/ })).toHaveCount(1);

    await page.reload();
    await page.getByRole("tab", { name: "Notes", exact: true }).click();
    await expect(editor.getByRole("button", { name: /Open photo/ })).toHaveCount(1);
  });
}

test("printed page numbers move the reader and survive a reload", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await installReviewFixture(page);
  await openGatsby(page);

  await openPrintedPages(page);
  await expect(page.getByLabel("Go to printed page")).toHaveCount(0);
  await capture(page, "printed-pages-empty");
  await page.getByLabel("This page is printed page").fill("1");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const status = page.getByRole("button", { name: /· Printed / });
  await expect(status).toBeVisible();

  await status.click();
  await page.getByLabel("Go to printed page").fill("60");
  await page.getByRole("button", { name: "Go", exact: true }).click();
  await expect(status).toHaveText(/Printed (?:60|59–60|60–61)$/);

  await status.click();
  await page.getByLabel("This page is printed page").fill("90");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(status).toHaveText(/Printed 90/);
  await page.reload();
  await expect(status).toHaveText(/Printed (?:8\d–)?9\d/);

  await openPrintedPages(page);
  await capture(page, "printed-pages-matched");
  await page.getByLabel("Go to printed page").fill("1");
  await page.getByRole("button", { name: "Go", exact: true }).click();
  await expect(status).toHaveText(/Printed 1(?:–\d)?$/);

  await openPrintedPages(page);
  await page.getByRole("button", { name: "Remove match for printed page 90" }).click();
  await page.getByRole("button", { name: "Remove match for printed page 1", exact: true }).click();
  await expect(page.getByLabel("Go to printed page")).toHaveCount(0);
});

test("a PDF page photo highlights its passage and sets the printed page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await installReviewFixture(page);
  await page.route("**/api/page-photos/*", (route) => route.fulfill({ json: { ok: true } }));
  await page.route("**/api/page-photos/read", (route) => route.fulfill({ json: pdfPageReading }));
  const photo = await photographBookPage(page);
  await page.goto("/library");
  await page
    .locator('input[type="file"][accept=".epub,.pdf"]')
    .first()
    .setInputFiles(resolve("e2e/fixtures/test-document.pdf"));
  await expect(page.getByTestId("pdf-container")).toBeVisible();

  await page.getByTestId("page-photo-input").setInputFiles({
    name: "page-12.jpg",
    mimeType: "image/jpeg",
    buffer: photo,
  });
  const dialog = page.getByRole("dialog", { name: "Add to notebook" });
  await dialog.getByRole("button", { name: "Add to notebook", exact: true }).click();
  await expect(dialog).toBeHidden();
  await page
    .locator(".ProseMirror:visible")
    .getByRole("button", { name: "Open photo, Printed page 12" })
    .click();
  await page.getByRole("button", { name: "Go to page" }).click();
  await expect(page.getByRole("button", { name: "2 / 2 · Printed 12" })).toBeVisible();
  await expect(page.locator(".pdf-highlight-overlay > div").first()).toBeVisible();
  await capture(page, "pdf-desktop");
});

test("photos added away from Notes keep earlier notes and every photo", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await installReviewFixture(page);
  await page.route("**/api/page-photos/*", (route) => route.fulfill({ json: { ok: true } }));
  const responses = [bookPageReading, notesReading];
  await page.route("**/api/page-photos/read", (route) =>
    route.fulfill({ json: responses.shift() }),
  );
  const [bookPage, notes] = [await photographBookPage(page), await photographNotes(page)];
  await openGatsby(page);
  const editor = page.locator(".ProseMirror:visible").first();
  await page.getByRole("tab", { name: "Notes", exact: true }).click();
  await editor.click();
  await page.keyboard.type("Written before the photos");
  await page.getByRole("tab", { name: "Discuss", exact: true }).click();

  await page.getByRole("button", { name: "Reader menu", exact: true }).click();
  await page.getByRole("menuitem", { name: "Actions", exact: true }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("menuitem", { name: "Add photos", exact: true }).click();
  await (
    await chooser
  ).setFiles([
    { name: "page.jpg", mimeType: "image/jpeg", buffer: bookPage },
    { name: "notes.jpg", mimeType: "image/jpeg", buffer: notes },
  ]);
  const dialog = page.getByRole("dialog", { name: "Add to notebook" });
  await expect(dialog.getByText("Reading photo…")).toHaveCount(0);
  await dialog.getByLabel(/^Note on “Reserving/).fill("he judges all of them");

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await dialog.getByRole("button", { name: "Add to notebook", exact: true }).click();
  await expect(dialog).toBeHidden();

  await expect(editor.getByText("Written before the photos")).toBeVisible();
  await expect(editor.getByRole("button", { name: /Open photo/ })).toHaveCount(2);
  await expect(editor.getByText("he judges all of them")).toBeVisible();
  await expect(editor.getByRole("button", { name: /Open photo/ }).first()).toBeInViewport();
});

test.describe("on a phone", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
    contextOptions: { reducedMotion: "reduce" },
  });

  test("the reader menu adds photos and opens printed pages", async ({ page }) => {
    await installReviewFixture(page);
    await page.route("**/api/page-photos/*", (route) => route.fulfill({ json: { ok: true } }));
    await page.route("**/api/page-photos/read", (route) =>
      route.fulfill({ json: bookPageReading }),
    );
    const bookPage = await photographBookPage(page);
    await openGatsby(page);

    const menuButton = page.getByRole("button", { name: "Reader menu", exact: true });
    await menuButton.tap();
    await expect(page.getByRole("menuitem", { name: "Actions", exact: true })).toBeVisible();
    await page.waitForTimeout(900);
    await capture(page, "phone-reader-menu");
    await page.getByRole("menuitem", { name: "Printed pages", exact: true }).tap();
    const printedPages = page.getByRole("dialog", { name: "Printed pages" });
    await expect(printedPages).toBeVisible();
    await capture(page, "phone-printed-pages");
    await page.keyboard.press("Escape");
    await expect(printedPages).toBeHidden();

    await menuButton.tap();
    await page.getByRole("menuitem", { name: "Actions", exact: true }).tap();
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("menuitem", { name: "Add photos", exact: true }).tap();
    await (
      await chooser
    ).setFiles([{ name: "page.jpg", mimeType: "image/jpeg", buffer: bookPage }]);
    const dialog = page.getByRole("dialog", { name: "Add to notebook" });
    await expect(dialog.getByText("Reading photo…")).toHaveCount(0);
    await capture(page, "phone-add-photos");
    await dialog.getByRole("button", { name: "Add to notebook", exact: true }).tap();
    await expect(dialog).toBeHidden();
    await expect(
      page.locator(".ProseMirror:visible").getByRole("button", { name: /Open photo/ }),
    ).toBeInViewport();
    await page.waitForTimeout(900);
    await capture(page, "phone-notes");
  });
});

test("deleting a book deletes its photos here and in sync", async ({ page }) => {
  await installReviewFixture(page);
  const deletedPhotos = new Set<string>();
  page.on("request", (request) => {
    if (!request.url().endsWith("/api/sync/push")) return;
    for (const change of request.postDataJSON().changes) {
      if (change.entity === "page_anchor" && change.data.deletedAt) {
        deletedPhotos.add(change.entityId);
      }
    }
  });
  await page.route("**/api/page-photos/*", (route) => route.fulfill({ json: { ok: true } }));
  const responses = [bookPageReading, notesReading];
  await page.route("**/api/page-photos/read", (route) =>
    route.fulfill({ json: responses.shift() }),
  );
  const [bookPage, notes] = [await photographBookPage(page), await photographNotes(page)];
  await openGatsby(page);
  await page.getByTestId("page-photo-input").setInputFiles([
    { name: "page.jpg", mimeType: "image/jpeg", buffer: bookPage },
    { name: "notes.jpg", mimeType: "image/jpeg", buffer: notes },
  ]);
  const dialog = page.getByRole("dialog", { name: "Add to notebook" });
  await dialog.getByRole("button", { name: "Add to notebook", exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(await storedPhotoCount(page)).toBe(2);

  await page.goto("/library");
  page.once("dialog", (confirmation) => confirmation.accept());
  await page.getByRole("button", { name: "Table view", exact: true }).click();
  await page.getByRole("button", { name: "Book actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Delete", exact: true }).click();

  await expect.poll(() => storedPhotoCount(page)).toBe(0);
  await expect.poll(() => deletedPhotos.size).toBe(2);
});

test("the reader Actions menu syncs only the current book", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "dark" });
  await installReviewFixture(page);
  await openGatsby(page);
  await page.getByRole("tab", { name: "Notes", exact: true }).click();
  const readerMenu = page.getByRole("button", { name: "Reader menu", exact: true });
  await readerMenu.click();
  await page.getByRole("menuitem", { name: "Actions", exact: true }).click();
  const sync = page.getByRole("menuitem", { name: "Sync to device", exact: true });
  await expect(sync).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Add photos", exact: true })).toBeVisible();
  await page.screenshot({
    path: ".intent/artifacts/page-photos/reader-actions.png",
    animations: "disabled",
    clip: { x: 980, y: 0, width: 460, height: 415 },
  });
  await sync.click();
  const dialog = page.getByRole("dialog", { name: "Sync to device" });
  await expect(dialog.getByText("The Great Gatsby", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("searchbox")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Sync 1 book" })).toBeDisabled();
});
