import { useState } from "react";
import { BookOpen, ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PagePhotoImage, photoLabel } from "~/components/page-photos/page-photo-image";
import { useReadingRail } from "~/components/reading-shell/reading-rail-context";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "~/components/ui/dialog";
import { usePageAnchors } from "~/hooks/use-page-anchors";
import { useWorkspace } from "~/lib/context/workspace-context";
import { hasPhoto } from "~/lib/page-anchors/page-anchor-types";
import { deletePageAnchorRequested } from "~/lib/themis/page-anchors/page-anchors-slice";
import { useAppStore } from "~/lib/themis/provider";

export function PagePhotoViewer({
  bookId,
  initialId,
  onClose,
}: {
  bookId: string;
  initialId: string;
  onClose: () => void;
}) {
  const store = useAppStore();
  const { navigateInCluster } = useWorkspace();
  const { mobile, setActiveTab } = useReadingRail();
  const [selectedId, setSelectedId] = useState(initialId);
  const photos = usePageAnchors(bookId).anchors.filter(hasPhoto);
  const index = photos.findIndex((photo) => photo.id === selectedId);
  const photo = photos[index];
  if (!photo) return null;

  const show = (next: number) => {
    const target = photos[next];
    if (target) setSelectedId(target.id);
  };
  const goToPage = () => {
    onClose();
    if (mobile) setActiveTab("Read");
    void navigateInCluster(bookId, photo.target);
  };
  const deletePhoto = () => {
    const neighbor = photos[index + 1] ?? photos[index - 1];
    store.dispatch(
      deletePageAnchorRequested(
        bookId,
        photo.id,
        () => (neighbor ? setSelectedId(neighbor.id) : onClose()),
        () => toast.error("Could not delete this photo. Try again."),
      ),
    );
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="flex h-[calc(100dvh-2rem)] flex-col sm:max-w-4xl"
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") show(index - 1);
          if (event.key === "ArrowRight") show(index + 1);
          event.stopPropagation();
        }}
      >
        <DialogTitle className="pr-10 leading-7">{photoLabel(photo.printedPage)}</DialogTitle>
        <div className="flex min-h-0 flex-1 items-center justify-center">
          <PagePhotoImage
            key={photo.id}
            anchorId={photo.id}
            alt={photoLabel(photo.printedPage)}
            className="max-h-full max-w-full rounded-md object-contain"
          />
        </div>
        <div className="flex items-center gap-1">
          {photos.length > 1 ? (
            <>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Previous photo"
                disabled={index === 0}
                onClick={() => show(index - 1)}
              >
                <ChevronLeft />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Next photo"
                disabled={index === photos.length - 1}
                onClick={() => show(index + 1)}
              >
                <ChevronRight />
              </Button>
            </>
          ) : null}
          <Button
            variant="ghost"
            size="icon"
            aria-label="Delete photo"
            className="ml-auto"
            onClick={deletePhoto}
          >
            <Trash2 />
          </Button>
          <Button onClick={goToPage}>
            <BookOpen data-icon="inline-start" />
            Go to page
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
