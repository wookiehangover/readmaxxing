import type { JSONContent } from "@tiptap/react";
import { markdownToTiptapJson } from "~/lib/editor/markdown-to-tiptap";
import {
  openEpubText,
  openPdfText,
  type BookPlace,
  type BookText,
  type ResolvedPassage,
} from "~/lib/page-anchors/book-text";
import {
  indexBookWords,
  locatePage,
  matchPassage,
  type BookWords,
} from "~/lib/page-anchors/passage-match";
import type { PageAnchor } from "~/lib/page-anchors/page-anchor-types";
import { photoReadingSchema, type PhotoReading } from "~/lib/page-anchors/photo-reading-schema";
import type { Highlight } from "~/lib/stores/annotations-store";
import { BookService } from "~/lib/stores/book-store";

const HIGHLIGHT_COLOR = "rgba(255, 213, 79, 0.4)";

export interface SearchableBook {
  readonly text: BookText;
  readonly words: BookWords;
}

export interface DraftPassage {
  readonly id: string;
  readonly quote: string;
  readonly note: string | null;
  readonly match: ResolvedPassage | null;
}

export interface PhotoDraft {
  readonly isBookPage: boolean;
  readonly place: BookPlace | null;
  readonly printedPage: string;
  readonly passages: readonly DraftPassage[];
  readonly notes: string;
}

export async function openSearchableBook(
  bookId: string,
  format: string | undefined,
): Promise<SearchableBook> {
  const data = await BookService.getBookData(bookId);
  if (!data) throw new Error("Download this book before you add photos.");
  const text = await (format === "pdf" ? openPdfText(data) : openEpubText(data));
  return { text, words: indexBookWords(text.sections) };
}

export async function requestPhotoReading(photo: Blob, signal: AbortSignal): Promise<PhotoReading> {
  const response = await fetch("/api/page-photos/read", {
    method: "POST",
    headers: { "Content-Type": photo.type },
    body: photo,
    signal,
  });
  if (response.status === 401) throw new Error("Sign in again to read photos.");
  if (!response.ok) throw new Error("The photo could not be read. Try again.");
  return photoReadingSchema.parse(await response.json());
}

export function draftFromReading(reading: PhotoReading, book: SearchableBook): PhotoDraft {
  if (reading.kind === "unreadable") {
    throw new Error("No readable text was found. Try a sharper photo.");
  }
  const isBookPage = reading.kind === "book_page";
  const page = isBookPage ? locatePage(book.words, reading.pageText) : null;
  const passages = reading.passages
    .filter(({ quote }) => quote.trim())
    .map(({ quote, before, note }) => {
      const range = matchPassage(book.words, quote, { page, before });
      return {
        id: crypto.randomUUID(),
        quote,
        note,
        range,
        match: range ? book.text.resolvePassage(range) : null,
      };
    });
  const start = page?.start ?? passages.find(({ range }) => range)?.range;
  return {
    isBookPage,
    place: start ? book.text.placeOf(start) : null,
    printedPage: reading.printedPage === null ? "" : String(reading.printedPage),
    passages: passages.map(({ range: _range, ...passage }) => passage),
    notes: reading.notes,
  };
}

function paragraph(text: string): JSONContent {
  return { type: "paragraph", content: [{ type: "text", text }] };
}

export function photoToNotebook(
  anchor: PageAnchor,
  draft: PhotoDraft,
  existing: readonly Highlight[],
): { highlights: Highlight[]; nodes: JSONContent[] } {
  const highlights: Highlight[] = [];
  const nodes: JSONContent[] = [
    { type: "pagePhoto", attrs: { anchorId: anchor.id, printedPage: anchor.printedPage ?? null } },
  ];
  for (const { quote, match, ...passage } of draft.passages) {
    const note = passage.note?.trim() ?? "";
    if (match) {
      const known = [...existing, ...highlights].find(
        ({ cfiRange }) => cfiRange === match.cfiRange,
      );
      const highlight: Highlight = known ?? {
        ...match,
        id: crypto.randomUUID(),
        bookId: anchor.bookId,
        color: HIGHLIGHT_COLOR,
        createdAt: Date.now(),
        ...(note ? { note } : {}),
      };
      if (!known) highlights.push(highlight);
      nodes.push({
        type: "highlightReference",
        attrs: {
          highlightId: highlight.id,
          cfiRange: highlight.cfiRange,
          text: highlight.text,
          page: highlight.pageNumber ?? null,
        },
      });
    } else {
      nodes.push({ type: "blockquote", content: [paragraph(quote)] });
    }
    if (note) nodes.push(paragraph(note));
  }
  if (draft.notes.trim()) {
    nodes.push(...(markdownToTiptapJson(draft.notes, { keepLineBreaks: true }).content ?? []));
  }
  nodes.push({ type: "paragraph" });
  return { highlights, nodes };
}
