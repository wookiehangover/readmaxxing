import { useState } from "react";
import { Image } from "lucide-react";
import { PagePhotoViewer } from "~/components/page-photos/page-photo-viewer";
import { PrintedPagesDialog } from "~/components/page-photos/printed-pages-dialog";
import { Button } from "~/components/ui/button";
import { usePageAnchors } from "~/hooks/use-page-anchors";
import type { ReadingLocation } from "~/lib/context/workspace-context";
import { hasPhoto } from "~/lib/page-anchors/page-anchor-types";
import { printedPageRange } from "~/lib/page-anchors/printed-pages";

export function PageStatus({ bookId, location }: { bookId: string; location: ReadingLocation }) {
  const { anchors, printedPages } = usePageAnchors(bookId);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [photoId, setPhotoId] = useState<string | null>(null);
  const { currentPage, totalPages, position } = location;
  if (currentPage === null || totalPages === null) return null;

  const printed =
    printedPages && position ? printedPageRange(printedPages, position.start, position.end) : null;
  const printedPageLength = printedPages ? 1 / printedPages.slope : 0;
  const photo = position
    ? anchors.find(
        (anchor) =>
          hasPhoto(anchor) &&
          anchor.position < position.end &&
          anchor.position + printedPageLength > position.start,
      )
    : undefined;

  const pages = `${currentPage} / ${totalPages}${
    printed
      ? ` · Printed ${printed.first === printed.last ? printed.last : `${printed.first}–${printed.last}`}`
      : ""
  }`;

  return (
    <div className="flex items-center gap-1.5 text-muted-foreground tabular-nums">
      <Button
        variant="ghost"
        className="h-auto rounded-sm border-0 p-0 text-xs font-normal hover:bg-transparent hover:underline"
        title="Printed page numbers"
        aria-label={`${pages}, set printed page numbers`}
        onClick={() => setDialogOpen(true)}
      >
        {pages}
      </Button>
      {photo ? (
        <Button
          variant="ghost"
          className="size-4 rounded-sm border-0 p-0"
          aria-label="Open your photo of this page"
          title="Your photo of this page"
          onClick={() => setPhotoId(photo.id)}
        >
          <Image className="size-3" />
        </Button>
      ) : null}
      {dialogOpen ? (
        <PrintedPagesDialog bookId={bookId} onClose={() => setDialogOpen(false)} />
      ) : null}
      {photoId ? (
        <PagePhotoViewer bookId={bookId} initialId={photoId} onClose={() => setPhotoId(null)} />
      ) : null}
    </div>
  );
}
