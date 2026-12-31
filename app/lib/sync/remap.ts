import { get, set, del, entries } from "idb-keyval";
import type { UseStore } from "idb-keyval";
import {
  getChapterUploadCacheStore,
  remapChapterUploadCache,
} from "~/lib/stores/chapter-upload-cache-store";
import type { PageAnchor } from "~/lib/page-anchors/page-anchor-types";
import { recordChange } from "./change-log";
import { isWellFormedEntry } from "./idb-entry";
import { appendOnlyMerge, lwwMerge } from "./merge";
import {
  getActiveSessionStore,
  getBookmarkStore,
  getBookDataStore,
  getBookStore,
  getChatSessionStore,
  getHighlightStore,
  getNotebookStore,
  getPageAnchorStore,
  getPositionStore,
} from "./stores";

export interface RemapStores {
  readonly bookStore: UseStore;
  readonly bookDataStore: UseStore;
  readonly positionStore: UseStore;
  readonly highlightStore: UseStore;
  readonly bookmarkStore: UseStore;
  readonly notebookStore: UseStore;
  readonly chatSessionStore: UseStore;
  readonly activeSessionStore: UseStore;
  readonly chapterUploadCacheStore?: UseStore;
  readonly pageAnchorStore?: UseStore;
}

let _defaults: RemapStores | null = null;
function getDefaultStores(): RemapStores {
  if (!_defaults) {
    _defaults = {
      bookStore: getBookStore(),
      bookDataStore: getBookDataStore(),
      positionStore: getPositionStore(),
      highlightStore: getHighlightStore(),
      bookmarkStore: getBookmarkStore(),
      notebookStore: getNotebookStore(),
      chatSessionStore: getChatSessionStore(),
      activeSessionStore: getActiveSessionStore(),
      chapterUploadCacheStore: getChapterUploadCacheStore(),
      pageAnchorStore: getPageAnchorStore(),
    };
  }
  return _defaults;
}

interface ChatMessageLike {
  id: string;
  [k: string]: unknown;
}

interface ChatSessionLike {
  id: string;
  bookId: string;
  messages: ChatMessageLike[];
  updatedAt: number;
  [k: string]: unknown;
}

function mergeSessionArrays(a: ChatSessionLike[], b: ChatSessionLike[]): ChatSessionLike[] {
  const byId = new Map<string, ChatSessionLike>();
  for (const s of a) byId.set(s.id, s);
  for (const s of b) {
    const existing = byId.get(s.id);
    if (!existing) {
      byId.set(s.id, s);
      continue;
    }
    const messages = appendOnlyMerge<ChatMessageLike>(
      existing.messages ?? [],
      s.messages ?? [],
      (m) => m.id,
    );
    const winner = s.updatedAt >= existing.updatedAt ? s : existing;
    byId.set(s.id, { ...winner, messages });
  }
  return Array.from(byId.values());
}

export async function remapBookId(
  fromId: string,
  toId: string,
  stores: RemapStores = getDefaultStores(),
): Promise<void> {
  if (!fromId || !toId || fromId === toId) return;

  const {
    bookStore,
    bookDataStore,
    positionStore,
    highlightStore,
    bookmarkStore,
    notebookStore,
    chatSessionStore,
    activeSessionStore,
    chapterUploadCacheStore,
    pageAnchorStore,
  } = stores;

  const fromData = await get<ArrayBuffer>(fromId, bookDataStore);
  if (fromData) {
    const toData = await get<ArrayBuffer>(toId, bookDataStore);
    if (!toData) await set(toId, fromData, bookDataStore);
    await del(fromId, bookDataStore);
  }

  const fromPos = await get<{ cfi: string; updatedAt: number }>(fromId, positionStore);
  if (fromPos) {
    const toPos = await get<{ cfi: string; updatedAt: number }>(toId, positionStore);
    const winner = toPos ? lwwMerge(toPos, fromPos) : fromPos;
    if (winner !== toPos) await set(toId, winner, positionStore);
    await del(fromId, positionStore);
  }

  const fromNotebook = await get<{ bookId: string; updatedAt: number; content: unknown }>(
    fromId,
    notebookStore,
  );
  if (fromNotebook) {
    const rewritten = { ...fromNotebook, bookId: toId };
    const toNotebook = await get<{ bookId: string; updatedAt: number; content: unknown }>(
      toId,
      notebookStore,
    );
    const winner = toNotebook ? lwwMerge(toNotebook, rewritten) : rewritten;
    if (winner !== toNotebook) await set(toId, winner, notebookStore);
    await del(fromId, notebookStore);
  }

  const allHighlights = await entries<string, Record<string, unknown>>(highlightStore);
  for (const entry of allHighlights) {
    if (!isWellFormedEntry(entry)) continue;
    const [hId, h] = entry;
    if (!h || h.bookId !== fromId) continue;
    await set(hId, { ...h, bookId: toId }, highlightStore);
  }

  const allBookmarks = await entries<string, Record<string, unknown>>(bookmarkStore);
  for (const entry of allBookmarks) {
    if (!isWellFormedEntry(entry)) continue;
    const [bookmarkId, bookmark] = entry;
    if (!bookmark || bookmark.bookId !== fromId) continue;
    const newId = bookmarkId.replace(`bookmark:${fromId}:`, `bookmark:${toId}:`);
    await del(bookmarkId, bookmarkStore);
    await set(newId, { ...bookmark, id: newId, bookId: toId }, bookmarkStore);
  }

  if (pageAnchorStore) {
    for (const entry of await entries<string, PageAnchor>(pageAnchorStore)) {
      if (!isWellFormedEntry(entry)) continue;
      const [id, anchor] = entry as [string, PageAnchor];
      if (anchor?.bookId !== fromId) continue;
      const moved = { ...anchor, bookId: toId, updatedAt: Date.now() };
      await set(id, moved, pageAnchorStore);
      await recordChange({
        entity: "page_anchor",
        entityId: id,
        operation: moved.deletedAt === undefined ? "put" : "delete",
        data: moved,
        timestamp: moved.updatedAt,
      });
    }
  }

  const fromSessions = await get<ChatSessionLike[]>(fromId, chatSessionStore);
  if (fromSessions && fromSessions.length > 0) {
    const toSessions = (await get<ChatSessionLike[]>(toId, chatSessionStore)) ?? [];
    const remapped = fromSessions.map((s) => ({ ...s, bookId: toId }));
    const merged = mergeSessionArrays(toSessions, remapped);
    await set(toId, merged, chatSessionStore);
    await del(fromId, chatSessionStore);
  }

  const fromActive = await get<string>(fromId, activeSessionStore);
  if (fromActive) {
    const toActive = await get<string>(toId, activeSessionStore);
    if (!toActive) await set(toId, fromActive, activeSessionStore);
    await del(fromId, activeSessionStore);
  }

  if (chapterUploadCacheStore) {
    await remapChapterUploadCache(fromId, toId, chapterUploadCacheStore);
  }

  const fromBook = await get<Record<string, unknown>>(fromId, bookStore);
  if (fromBook && fromBook.deletedAt == null) {
    const now = Date.now();
    await set(fromId, { ...fromBook, deletedAt: now, updatedAt: now }, bookStore);
  }
}
