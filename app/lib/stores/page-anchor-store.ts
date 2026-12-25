import { del, entries, get, set, update } from "idb-keyval";
import { DEMO_BOOK_ID } from "~/lib/onboarding/demo-content";
import { hasPhoto, type PageAnchor } from "~/lib/page-anchors/page-anchor-types";
import { parsePageAnchor } from "~/lib/page-anchors/page-anchor-schema";
import { recordChange } from "~/lib/sync/change-log";
import { isWellFormedEntry } from "~/lib/sync/idb-entry";
import { getPageAnchorStore, getPagePhotoStore } from "~/lib/sync/stores";

interface StoredPhoto {
  readonly blob: Blob;
  readonly uploaded: boolean;
}

export interface NewPageAnchor {
  readonly anchor: PageAnchor;
  readonly photo?: Blob;
}

async function persist(anchor: PageAnchor): Promise<void> {
  await set(anchor.id, anchor, getPageAnchorStore());
  await recordChange({
    entity: "page_anchor",
    entityId: anchor.id,
    operation: anchor.deletedAt === undefined ? "put" : "delete",
    data: anchor,
    timestamp: anchor.updatedAt,
  });
}

async function readAll(): Promise<PageAnchor[]> {
  const anchors: PageAnchor[] = [];
  for (const entry of await entries(getPageAnchorStore())) {
    if (!isWellFormedEntry(entry)) continue;
    const anchor = parsePageAnchor(entry[1]);
    if (anchor && anchor.deletedAt === undefined) anchors.push(anchor);
  }
  return anchors;
}

export const PageAnchorService = {
  async getByBook(bookId: string): Promise<PageAnchor[]> {
    return (await readAll()).filter((anchor) => anchor.bookId === bookId);
  },

  async save({ anchor, photo }: NewPageAnchor): Promise<PageAnchor> {
    if (photo) {
      await set(
        anchor.id,
        { blob: photo, uploaded: false } satisfies StoredPhoto,
        getPagePhotoStore(),
      );
    }
    const saved = { ...anchor, updatedAt: Date.now() };
    await persist(saved);
    return saved;
  },

  async delete(id: string): Promise<void> {
    const anchor = await get<PageAnchor>(id, getPageAnchorStore());
    if (!anchor) return;
    const now = Date.now();
    await persist({ ...anchor, text: undefined, updatedAt: now, deletedAt: now });
    await del(id, getPagePhotoStore());
  },

  async getPendingPhotos(): Promise<{ id: string; blob: Blob }[]> {
    const pending: { id: string; blob: Blob }[] = [];
    for (const anchor of await readAll()) {
      if (!hasPhoto(anchor) || anchor.bookId === DEMO_BOOK_ID) continue;
      const photo = await get<StoredPhoto>(anchor.id, getPagePhotoStore());
      if (photo && !photo.uploaded) pending.push({ id: anchor.id, blob: photo.blob });
    }
    return pending;
  },

  async markPhotoUploaded(id: string): Promise<void> {
    if (!(await get(id, getPagePhotoStore()))) return;
    await update<StoredPhoto>(id, (photo) => ({ ...photo!, uploaded: true }), getPagePhotoStore());
  },

  async getPhoto(id: string): Promise<Blob | null> {
    const stored = await get<StoredPhoto>(id, getPagePhotoStore());
    if (stored) return stored.blob;
    const response = await fetch(`/api/page-photos/${id}`);
    if (!response.ok) return null;
    const blob = await response.blob();
    await set(id, { blob, uploaded: true } satisfies StoredPhoto, getPagePhotoStore());
    return blob;
  },
};
