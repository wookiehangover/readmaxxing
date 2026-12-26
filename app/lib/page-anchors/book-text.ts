import { generateCfi, openPublication, openZipResourceProvider } from "@readmaxxing/epub-successor";
import type { TextItem } from "pdfjs-dist/types/src/display/api";
import { bookPositionAt, buildBookPositionMap } from "~/lib/epub/book-position";
import {
  generateSuccessorPositions,
  rangesAtTextSpans,
  sectionMetadata,
} from "~/lib/epub/successor-reader-adapter";
import type { PassageRange, TextSection } from "~/lib/page-anchors/passage-match";
import type { Highlight } from "~/lib/stores/annotations-store";

export type ResolvedPassage = Pick<
  Highlight,
  "cfiRange" | "text" | "pageNumber" | "textOffset" | "textLength"
>;

export interface BookPlace {
  readonly target: string;
  readonly position: number;
}

export interface BookText {
  readonly sections: readonly TextSection[];
  resolvePassage(range: PassageRange): ResolvedPassage | null;
  placeOf(range: PassageRange): BookPlace | null;
}

function collapse(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export async function openEpubText(data: ArrayBuffer): Promise<BookText> {
  const provider = await openZipResourceProvider(data.slice(0));
  try {
    const { publication } = await openPublication(provider);
    if (!publication) throw new Error("This EPUB could not be opened");
    const map = buildBookPositionMap(await generateSuccessorPositions(publication, provider));
    const documents = new Map<number, Document>();
    const sections: TextSection[] = [];
    for (const [index, link] of publication.readingOrder.entries()) {
      const document = new DOMParser().parseFromString(
        await provider.readText(link.href),
        "application/xhtml+xml",
      );
      if (!document.body || document.querySelector("parsererror")) continue;
      documents.set(index, document);
      sections.push({ index, text: document.body.textContent ?? "" });
    }
    const textOf = (index: number) =>
      sections.find((section) => section.index === index)?.text ?? "";
    const cfiOf = ({ sectionIndex, start, end }: PassageRange) => {
      const document = documents.get(sectionIndex);
      if (!document) return null;
      const [range] = rangesAtTextSpans(document, document.body, [[start, end]]);
      return range ? generateCfi(range, sectionMetadata(publication, sectionIndex)) : null;
    };

    return {
      sections,
      resolvePassage(range) {
        const cfiRange = cfiOf(range);
        if (!cfiRange) return null;
        return {
          cfiRange,
          text: collapse(textOf(range.sectionIndex).slice(range.start, range.end)),
        };
      },
      placeOf(range) {
        const target = cfiOf(range);
        const length = textOf(range.sectionIndex).length;
        const position = bookPositionAt(map, range.sectionIndex, range.start / length);
        return target && position !== null ? { target, position } : null;
      },
    };
  } finally {
    provider.close();
  }
}

interface PdfPageText {
  readonly text: string;
  readonly joins: readonly number[];
}

function joinPdfItems(items: readonly string[]): PdfPageText {
  let text = "";
  const joins: number[] = [];
  for (const item of items) {
    if (text) {
      joins.push(text.length);
      text += " ";
    }
    text += item;
  }
  return { text, joins };
}

function textLayerOffset(page: PdfPageText, offset: number): number {
  return offset - page.joins.filter((join) => join < offset).length;
}

export async function openPdfText(data: ArrayBuffer): Promise<BookText> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).href;
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(data).slice() });
  try {
    const document = await loadingTask.promise;
    const pages = new Map<number, PdfPageText>();
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      pages.set(
        pageNumber,
        joinPdfItems(
          content.items.filter((item): item is TextItem => "str" in item).map((item) => item.str),
        ),
      );
      page.cleanup();
    }
    return {
      sections: Array.from(pages, ([index, page]) => ({ index, text: page.text })),
      resolvePassage({ sectionIndex, start, end }) {
        const page = pages.get(sectionIndex);
        if (!page) return null;
        const textOffset = textLayerOffset(page, start);
        const textLength = textLayerOffset(page, end) - textOffset;
        return {
          cfiRange: `pdf:page:${sectionIndex}:offset:${textOffset}:len:${textLength}`,
          text: collapse(page.text.slice(start, end)),
          pageNumber: sectionIndex,
          textOffset,
          textLength,
        };
      },
      placeOf: ({ sectionIndex }) => ({
        target: `page:${sectionIndex}`,
        position: sectionIndex,
      }),
    };
  } finally {
    await loadingTask.destroy();
  }
}
