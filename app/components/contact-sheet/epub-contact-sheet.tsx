import type { ReactNode } from "react";
import type { PageSheet } from "@readmaxxing/epub-successor";
import { ContactSheet } from "~/components/contact-sheet/contact-sheet";
import type { ContactSheetWindow } from "~/components/contact-sheet/contact-sheet-types";
import { EpubSectionPages } from "~/components/contact-sheet/epub-section-pages";
import {
  useEpubSheetPages,
  type EpubSheetSection,
} from "~/components/contact-sheet/use-epub-sheet-pages";
import type { TocEntry } from "~/lib/context/reader-context";
import type { SuccessorRenditionAdapter } from "~/lib/epub/successor-reader-adapter";
import type { ReaderBookLike } from "~/lib/epub/successor-toc";

function renderSections(
  sheet: PageSheet,
  sections: readonly EpubSheetSection[],
  visible: ContactSheetWindow,
): ReactNode[] {
  const { columns, tileWidth, tileHeight, gap } = visible;
  const segments: ReactNode[] = [];
  for (let row = visible.firstRow; row < visible.lastRow; row += 1) {
    const rowStart = row * columns;
    const rowEnd = rowStart + columns;
    for (const section of sections) {
      if (section.firstPage >= rowEnd) break;
      const first = Math.max(rowStart, section.firstPage);
      const last = Math.min(rowEnd, section.firstPage + section.pageCount);
      if (last <= first || !section.measurement) continue;
      segments.push(
        <EpubSectionPages
          key={`${section.spineIndex}:${row % visible.rowPoolSize}`}
          sheet={sheet}
          spineIndex={section.spineIndex}
          startPage={first - section.firstPage}
          pageCount={last - first}
          tileWidth={tileWidth}
          tileHeight={tileHeight}
          gap={gap}
          top={visible.paddingBlock + row * visible.rowHeight}
          inlineStart={visible.paddingInline + (first - rowStart) * (tileWidth + gap)}
        />,
      );
    }
  }
  return segments;
}

interface EpubContactSheetProps {
  sheet: PageSheet;
  rendition: SuccessorRenditionAdapter;
  book: ReaderBookLike;
  toc: TocEntry[];
  currentCfi: string | null;
  onSelect: (cfi: string) => void;
  onClose: () => void;
}

export function EpubContactSheet({
  sheet,
  rendition,
  book,
  toc,
  currentCfi,
  onSelect,
  onClose,
}: EpubContactSheetProps) {
  const { measureHostRef, sections, pages, chapters, currentIndex } = useEpubSheetPages({
    sheet,
    rendition,
    book,
    toc,
    currentCfi,
  });

  const handleSelect = (index: number) => {
    const section = sections.find((candidate) => index < candidate.firstPage + candidate.pageCount);
    if (!section) return;
    onSelect(
      section.measurement?.pageStarts[index - section.firstPage] ??
        `epubcfi(/6/${(section.spineIndex + 1) * 2}!/4)`,
    );
  };

  return (
    <>
      <div
        ref={measureHostRef}
        aria-hidden="true"
        className="pointer-events-none invisible absolute size-0 overflow-hidden"
      />
      <ContactSheet
        pages={pages}
        chapters={chapters}
        currentIndex={currentIndex}
        aspectRatio={sheet.geometry.width / sheet.geometry.height}
        direction={sheet.direction}
        onSelect={handleSelect}
        onClose={onClose}
      >
        {(visible) => renderSections(sheet, sections, visible)}
      </ContactSheet>
    </>
  );
}
