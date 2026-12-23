import { createStore, type UseStore } from "idb-keyval";

const objectStores = {
  "ebook-reader-db": "books",
  "ebook-reader-book-data": "book-data",
  "ebook-reader-positions": "positions",
  "ebook-reader-remote-positions": "positions",
  "ebook-reader-reading-history": "history",
  "ebook-reader-highlights": "highlights",
  "ebook-reader-bookmarks": "bookmarks",
  "ebook-reader-notebooks": "notebooks",
  "ebook-reader-chat-sessions": "sessions",
  "ebook-reader-active-session": "active-session",
  "ebook-reader-chats": "chats",
  "ebook-reader-sync-flags": "flags",
  "ebook-reader-chapter-questions": "questions",
  "ebook-reader-reviews": "reviews",
  "ebook-reader-sync-cursors": "cursors",
  "ebook-reader-changelog": "changes",
  "ebook-reader-chapter-uploads": "uploaded",
  "ebook-reader-locations": "locations",
  "workspace-last-opened-db": "last-opened",
  "ebook-reader-book-prefs": "prefs",
} as const;

export const indexedDatabaseNames: readonly string[] = [
  ...Object.keys(objectStores),
  "ebook-reader-workspace",
];

function lazyStore(database: keyof typeof objectStores): () => UseStore {
  let store: UseStore | undefined;
  return () => (store ??= createStore(database, objectStores[database]));
}

export const getBookStore = lazyStore("ebook-reader-db");
export const getBookDataStore = lazyStore("ebook-reader-book-data");
export const getPositionStore = lazyStore("ebook-reader-positions");
export const getRemotePositionStore = lazyStore("ebook-reader-remote-positions");
export const getReadingHistoryStore = lazyStore("ebook-reader-reading-history");
export const getHighlightStore = lazyStore("ebook-reader-highlights");
export const getBookmarkStore = lazyStore("ebook-reader-bookmarks");
export const getNotebookStore = lazyStore("ebook-reader-notebooks");
export const getChatSessionStore = lazyStore("ebook-reader-chat-sessions");
export const getActiveSessionStore = lazyStore("ebook-reader-active-session");
export const getChatMessagesStore = lazyStore("ebook-reader-chats");
export const getSyncFlagsStore = lazyStore("ebook-reader-sync-flags");
export const getChapterQuestionsStore = lazyStore("ebook-reader-chapter-questions");
export const getReviewsStore = lazyStore("ebook-reader-reviews");
export const getCursorStore = lazyStore("ebook-reader-sync-cursors");
export const getChangeLogStore = lazyStore("ebook-reader-changelog");
export const getChapterUploadCacheStore = lazyStore("ebook-reader-chapter-uploads");
export const getLocationsStore = lazyStore("ebook-reader-locations");
export const getLastOpenedStore = lazyStore("workspace-last-opened-db");
export const getBookPreferencesStore = lazyStore("ebook-reader-book-prefs");
