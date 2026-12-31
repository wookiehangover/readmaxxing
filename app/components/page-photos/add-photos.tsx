import { useImperativeHandle, useRef, useState, type Ref } from "react";
import { Camera, Plus } from "lucide-react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { PhotoImportCard } from "~/components/page-photos/photo-import-card";
import { useReadingRail } from "~/components/reading-shell/reading-rail-context";
import { ReadingRailMenuPortal } from "~/components/reading-shell/reading-rail-menu-portal";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "~/components/ui/dialog";
import { usePhotoImport } from "~/hooks/use-photo-import";
import { useAuth } from "~/lib/context/auth-context";

export interface AddPhotosHandle {
  choosePhotos: () => void;
}

const REVEAL_ATTEMPTS = 40;
const SAME_PAGE_DISTANCE = 0.05;

function revealPhoto(anchorId: string, attempt = 0) {
  const photo = document.querySelector(`[data-page-photo="${anchorId}"]`);
  if (photo) photo.scrollIntoView({ block: "start", behavior: "smooth" });
  else if (attempt < REVEAL_ATTEMPTS)
    window.setTimeout(() => revealPhoto(anchorId, attempt + 1), 50);
}

export function AddPhotos({ bookId, ref }: { bookId: string; ref: Ref<AddPhotosHandle> }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const { activeTab, setActiveTab } = useReadingRail();
  const [closed, setClosed] = useState(false);
  const { items, anchors, saving, addFiles, removeItem, retryItem, updateItem, reset, save } =
    usePhotoImport(bookId);
  const reading = items.some((item) => !item.draft && !item.error);
  const ready = items.some((item) => item.draft);

  const choosePhotos = () => {
    if (isAuthenticated) {
      inputRef.current?.click();
      return;
    }
    toast("Sign in to add photos.", {
      action: { label: "Sign in", onClick: () => navigate(`/login?book=${bookId}`) },
    });
  };

  useImperativeHandle(ref, () => ({ choosePhotos }));

  const handleClose = () => {
    if (saving) return;
    if (!ready) {
      reset();
      return;
    }
    setClosed(true);
    toast("Photos not added.", { action: { label: "Undo", onClick: () => setClosed(false) } });
  };

  const handleSave = () => {
    save()
      .then(([firstId]) => {
        if (!firstId) return;
        setActiveTab("Notes");
        revealPhoto(firstId);
      })
      .catch((error: unknown) => {
        console.error("Failed to save page photos:", error);
        toast.error("Some photos were not saved. Try again.");
      });
  };

  return (
    <>
      {activeTab === "Notes" ? (
        <ReadingRailMenuPortal>
          <Button
            variant="ghost"
            size="icon"
            title="Add photos of your pages or notes"
            aria-label="Add photos"
            className="order-first"
            onClick={choosePhotos}
          >
            <Camera className="size-4" />
          </Button>
        </ReadingRailMenuPortal>
      ) : null}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        data-testid="page-photo-input"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length === 0) return;
          if (closed) reset();
          setClosed(false);
          addFiles(files);
        }}
      />
      {items.length > 0 && !closed ? (
        <Dialog
          open
          disablePointerDismissal
          onOpenChange={(open) => {
            if (!open) handleClose();
          }}
        >
          <DialogContent
            className="flex max-h-[calc(100dvh-2rem)] flex-col sm:max-w-xl"
            onKeyDown={(event) => event.stopPropagation()}
          >
            <DialogTitle className="leading-7">Add to notebook</DialogTitle>
            <ul className="-mx-4 flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto px-4 pb-4">
              {items.map((item) => (
                <PhotoImportCard
                  key={item.id}
                  item={item}
                  alreadyAdded={
                    !saving &&
                    anchors.some(
                      (anchor) =>
                        anchor.kind === "matched_photo" &&
                        item.draft?.place &&
                        Math.abs(anchor.position - item.draft.place.position) < SAME_PAGE_DISTANCE,
                    )
                  }
                  disabled={saving}
                  onChange={(draft) => updateItem(item.id, { draft })}
                  onRemove={() => removeItem(item.id)}
                  onRetry={() => retryItem(item)}
                />
              ))}
            </ul>
            <DialogFooter className="mt-0">
              <Button
                variant="ghost"
                className="sm:mr-auto"
                disabled={saving}
                onClick={choosePhotos}
              >
                <Plus data-icon="inline-start" />
                More photos
              </Button>
              <Button disabled={reading || !ready || saving} onClick={handleSave}>
                {saving ? "Adding…" : "Add to notebook"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}
