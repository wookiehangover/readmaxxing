import { useEffect, useMemo, useState } from "react";
import { ContactSheet } from "~/components/contact-sheet/contact-sheet";
import {
  PdfPageThumbnail,
  type PdfThumbnailCache,
} from "~/components/contact-sheet/pdf-page-thumbnail";
import type { PdfChapterStart } from "~/hooks/use-pdf-lifecycle";

interface PdfContactSheetProps {
  doc: any;
  totalPages: number;
  currentPage: number;
  chapterStarts: readonly PdfChapterStart[];
  pageColors?: { background: string; foreground: string };
  onSelect: (page: number) => void;
  onClose: () => void;
}

export function PdfContactSheet({
  doc,
  totalPages,
  currentPage,
  chapterStarts,
  pageColors,
  onSelect,
  onClose,
}: PdfContactSheetProps) {
  const [aspectRatio, setAspectRatio] = useState<number | null>(null);
  const [cache] = useState<PdfThumbnailCache>(() => new Map());

  useEffect(() => {
    let cancelled = false;
    doc
      .getPage(1)
      .then((page: any) => {
        const { width, height } = page.getViewport({ scale: 1 });
        if (!cancelled) setAspectRatio(width / height);
      })
      .catch(console.error);
    return () => {
      cancelled = true;
    };
  }, [doc]);

  const pages = useMemo(
    () =>
      Array.from({ length: totalPages }, (_, index) => ({
        key: String(index + 1),
        label: String(index + 1),
      })),
    [totalPages],
  );
  const chapters = useMemo(
    () => chapterStarts.map(({ label, page }) => ({ label, pageIndex: page - 1 })),
    [chapterStarts],
  );

  if (aspectRatio === null) return null;

  return (
    <ContactSheet
      pages={pages}
      chapters={chapters}
      currentIndex={currentPage - 1}
      aspectRatio={aspectRatio}
      onSelect={(index) => onSelect(index + 1)}
      onClose={onClose}
    >
      {({ firstRow, lastRow, columns, tileWidth, tileHeight, gap, ...grid }) =>
        pages.slice(firstRow * columns, lastRow * columns).map((page, offset) => {
          const index = firstRow * columns + offset;
          return (
            <PdfPageThumbnail
              key={page.key}
              doc={doc}
              cache={cache}
              pageNumber={index + 1}
              width={tileWidth}
              height={tileHeight}
              top={grid.paddingBlock + Math.floor(index / columns) * grid.rowHeight}
              left={grid.paddingInline + (index % columns) * (tileWidth + gap)}
              pageColors={pageColors}
            />
          );
        })
      }
    </ContactSheet>
  );
}
