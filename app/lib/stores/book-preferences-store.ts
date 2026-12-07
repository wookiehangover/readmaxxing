import { get, update } from "idb-keyval";
import type { FontWeight } from "~/lib/settings";
import { getBookPreferencesStore } from "~/lib/sync/stores";

export interface BookPreferences {
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: FontWeight;
  lineHeight?: number;
  textAlign?: "left" | "center" | "right" | "justify";
  readerLayout?: "single" | "spread" | "scroll";
  pdfLayout?: "original" | "fit-height" | "fit-width" | "two-page" | "continuous";
}

export async function getBookPreferences(bookId: string): Promise<BookPreferences | undefined> {
  return get<BookPreferences>(bookId, getBookPreferencesStore());
}

export async function saveBookPreferences(bookId: string, prefs: BookPreferences): Promise<void> {
  return update<BookPreferences>(
    bookId,
    (current) => ({ ...current, ...prefs }),
    getBookPreferencesStore(),
  );
}
