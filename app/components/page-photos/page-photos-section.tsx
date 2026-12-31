import { useState } from "react";
import { PagePhotoImage, photoLabel } from "~/components/page-photos/page-photo-image";
import { PagePhotoViewer } from "~/components/page-photos/page-photo-viewer";
import { Separator } from "~/components/ui/separator";
import { usePageAnchors } from "~/hooks/use-page-anchors";
import { hasPhoto } from "~/lib/page-anchors/page-anchor-types";

export function PagePhotosSection({ bookId }: { bookId: string }) {
  const photos = usePageAnchors(bookId).anchors.filter(hasPhoto);
  const [openId, setOpenId] = useState<string | null>(null);
  if (photos.length === 0) return null;

  return (
    <>
      <Separator />
      <section aria-labelledby={`photos-${bookId}`} className="flex min-w-0 flex-col gap-2">
        <h3 id={`photos-${bookId}`} className="text-xs font-medium text-foreground">
          Photos
        </h3>
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(5rem,1fr))] gap-3">
          {photos.map((photo) => (
            <li key={photo.id}>
              <button
                type="button"
                onClick={() => setOpenId(photo.id)}
                aria-label={`Open photo, ${photoLabel(photo.printedPage)}`}
                className="group/photo flex w-full flex-col gap-1 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <PagePhotoImage
                  anchorId={photo.id}
                  alt=""
                  className="aspect-[3/4] w-full rounded-sm object-cover object-top outline-1 -outline-offset-1 outline-foreground/10"
                />
                <span className="text-xs text-muted-foreground tabular-nums transition-colors group-hover/photo:text-foreground">
                  {photo.printedPage === undefined ? "Photo" : `p. ${photo.printedPage}`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      {openId ? (
        <PagePhotoViewer bookId={bookId} initialId={openId} onClose={() => setOpenId(null)} />
      ) : null}
    </>
  );
}
