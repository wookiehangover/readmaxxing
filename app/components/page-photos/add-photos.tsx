import { useRef } from "react";
import { Camera, Plus } from "lucide-react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { PhotoImportCard } from "~/components/page-photos/photo-import-card";
import { ReadingRailMenuPortal } from "~/components/reading-shell/reading-rail-menu-portal";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "~/components/ui/dialog";
import { usePhotoImport } from "~/hooks/use-photo-import";
import { useAuth } from "~/lib/context/auth-context";

export function AddPhotos({ bookId }: { bookId: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const { items, saving, addFiles, removeItem, retryItem, updateItem, reset, save } =
    usePhotoImport(bookId);
  const reading = items.some((item) => !item.draft && !item.error);
  const ready = items.some((item) => item.draft);

  const choosePhotos = () => {
    if (isAuthenticated) {
      inputRef.current?.click();
      return;
    }
    toast("Sign in to add photos.", {
      action: { label: "Sign in", onClick: () => navigate("/login") },
    });
  };

  const handleSave = () => {
    save().catch((error: unknown) => {
      console.error("Failed to save page photos:", error);
      toast.error("Some photos were not saved. Try again.");
    });
  };

  return (
    <>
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
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        data-testid="page-photo-input"
        onChange={(event) => {
          addFiles(Array.from(event.target.files ?? []));
          event.target.value = "";
        }}
      />
      {items.length > 0 ? (
        <Dialog
          open
          disablePointerDismissal
          onOpenChange={(open) => {
            if (!open && !saving) reset();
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
