import { useCallback, useEffect, useRef, useState } from "react";
import type { JSONContent } from "@tiptap/react";
import {
  printedPageTarget,
  targetAtPosition,
  useBookLocation,
  usePageAnchors,
} from "~/hooks/use-page-anchors";
import { useWorkspace } from "~/lib/context/workspace-context";
import type { PageAnchor } from "~/lib/page-anchors/page-anchor-types";
import {
  draftFromReading,
  openSearchableBook,
  photoToNotebook,
  requestPhotoReading,
  type PhotoDraft,
  type SearchableBook,
} from "~/lib/page-anchors/photo-draft";
import { AnnotationService } from "~/lib/stores/annotations-store";
import { preparePhoto, UnsupportedPhotoError } from "~/lib/page-anchors/prepare-photo";
import { parsePrintedPage } from "~/lib/page-anchors/printed-pages";
import {
  addHighlightRequested,
  updateNotebookRequested,
} from "~/lib/themis/annotations/annotations-slice";
import { savePageAnchorRequested } from "~/lib/themis/page-anchors/page-anchors-slice";
import { useAppStore } from "~/lib/themis/provider";

const CONCURRENT_READS = 3;

export interface PhotoImportItem {
  readonly id: string;
  readonly file: File;
  readonly photo: Blob | null;
  readonly draft: PhotoDraft | null;
  readonly error: string | null;
  readonly canRetry: boolean;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "The photo could not be read. Try again.";
}

function withoutTrailingBlank(nodes: readonly JSONContent[] = []): readonly JSONContent[] {
  const last = nodes.at(-1);
  return last?.type === "paragraph" && !last.content ? nodes.slice(0, -1) : nodes;
}

export function usePhotoImport(bookId: string) {
  const store = useAppStore();
  const { notebookEditorCallbackMap } = useWorkspace();
  const format = store.booksSelectors.selectBookById.useValue(bookId)?.format;
  const { anchors, printedPages } = usePageAnchors(bookId);
  const location = useBookLocation(bookId);
  const highlights = store.annotationsSelectors.selectHighlightsByBook.useValue(bookId);
  const [items, setItems] = useState<readonly PhotoImportItem[]>([]);
  const [saving, setSaving] = useState(false);
  const bookRef = useRef<Promise<SearchableBook> | null>(null);
  const queueRef = useRef<PhotoImportItem[]>([]);
  const readingRef = useRef(new Map<string, AbortController>());

  const updateItem = useCallback((id: string, update: Partial<PhotoImportItem>) => {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, ...update } : item)));
  }, []);

  const readNext = useCallback(() => {
    while (readingRef.current.size < CONCURRENT_READS) {
      const item = queueRef.current.shift();
      if (!item) return;
      const controller = new AbortController();
      readingRef.current.set(item.id, controller);
      void (async () => {
        try {
          const photo = await preparePhoto(item.file);
          updateItem(item.id, { photo });
          bookRef.current ??= openSearchableBook(bookId, format);
          const [reading, book] = await Promise.all([
            requestPhotoReading(photo, controller.signal),
            bookRef.current,
          ]);
          updateItem(item.id, { draft: draftFromReading(reading, book) });
        } catch (error) {
          if (controller.signal.aborted) return;
          bookRef.current?.catch(() => {
            bookRef.current = null;
          });
          updateItem(item.id, {
            error: errorMessage(error),
            canRetry: !(error instanceof UnsupportedPhotoError),
          });
        } finally {
          readingRef.current.delete(item.id);
          if (!controller.signal.aborted) readNext();
        }
      })();
    }
  }, [bookId, format, updateItem]);

  const addFiles = useCallback(
    (files: readonly File[]) => {
      const added = files.map((file) => ({
        id: crypto.randomUUID(),
        file,
        photo: null,
        draft: null,
        error: null,
        canRetry: true,
      }));
      setItems((current) => [...current, ...added]);
      queueRef.current.push(...added);
      readNext();
    },
    [readNext],
  );

  const removeItem = useCallback(
    (id: string) => {
      queueRef.current = queueRef.current.filter((item) => item.id !== id);
      const reading = readingRef.current.get(id);
      reading?.abort();
      readingRef.current.delete(id);
      setItems((current) => current.filter((item) => item.id !== id));
      readNext();
    },
    [readNext],
  );

  const retryItem = useCallback(
    (item: PhotoImportItem) => {
      updateItem(item.id, { error: null });
      queueRef.current.push(item);
      readNext();
    },
    [readNext, updateItem],
  );

  const reset = useCallback(() => {
    queueRef.current = [];
    for (const controller of readingRef.current.values()) controller.abort();
    readingRef.current.clear();
    bookRef.current = null;
    setItems([]);
  }, []);

  useEffect(() => reset, [reset]);

  const anchorFor = ({ id, draft }: { id: string; draft: PhotoDraft }): PageAnchor => {
    const isPdf = format === "pdf";
    const printedPage = parsePrintedPage(draft.printedPage);
    const current = location?.position?.start ?? 1;
    const place =
      draft.place ??
      (printedPage !== undefined && printedPages
        ? printedPageTarget(anchors, printedPages, printedPage, isPdf)
        : { target: targetAtPosition(current, isPdf), position: current });
    const now = Date.now();
    return {
      id,
      bookId,
      kind: draft.isBookPage && draft.place ? "matched_photo" : "photo",
      ...place,
      printedPage,
      text: draft.notes.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    };
  };

  const save = async (): Promise<string[]> => {
    const saved: string[] = [];
    setSaving(true);
    try {
      const known = [...highlights];
      for (const { id, photo, draft } of items) {
        if (!photo || !draft) continue;
        const anchor = anchorFor({ id, draft });
        const result = photoToNotebook(anchor, draft, known);
        await new Promise<void>((resolve, reject) => {
          store.dispatch(
            savePageAnchorRequested({ anchor, photo }, resolve, (error) =>
              reject(new Error(error)),
            ),
          );
        });
        for (const highlight of result.highlights) {
          await new Promise<void>((resolve, reject) => {
            store.dispatch(
              addHighlightRequested(
                highlight,
                () => resolve(),
                (error) => reject(new Error(error)),
              ),
            );
          });
          known.push(highlight);
        }
        const editor = notebookEditorCallbackMap.current.get(bookId);
        if (editor) {
          const content = withoutTrailingBlank(editor.getContent().content);
          editor.replaceContentFrom(content.length, result.nodes);
        } else {
          const stored = await AnnotationService.getNotebook(bookId);
          const content = [...withoutTrailingBlank(stored?.content.content), ...result.nodes];
          await new Promise<void>((resolve, reject) => {
            store.dispatch(
              updateNotebookRequested(
                bookId,
                { type: "doc", content },
                true,
                () => resolve(),
                (error) => reject(new Error(error)),
              ),
            );
          });
        }
        setItems((current) => current.filter((item) => item.id !== id));
        saved.push(id);
      }
      return saved;
    } finally {
      setSaving(false);
    }
  };

  return { items, anchors, saving, addFiles, removeItem, retryItem, updateItem, reset, save };
}
