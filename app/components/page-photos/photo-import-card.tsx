import { useId } from "react";
import { X } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { useBlobObjectUrl } from "~/hooks/use-blob-object-url";
import type { PhotoImportItem } from "~/hooks/use-photo-import";
import type { PhotoDraft } from "~/lib/page-anchors/photo-draft";
import { cn } from "~/lib/utils";

function DraftEditor({
  draft,
  alreadyAdded,
  disabled,
  onChange,
}: {
  draft: PhotoDraft;
  alreadyAdded: boolean;
  disabled: boolean;
  onChange: (draft: PhotoDraft) => void;
}) {
  const id = useId();
  return (
    <>
      <div className="flex items-center gap-2 pr-8">
        <Label htmlFor={id} className="font-normal">
          Printed page
        </Label>
        <Input
          id={id}
          inputMode="numeric"
          autoComplete="off"
          disabled={disabled}
          value={draft.printedPage}
          onChange={(event) => onChange({ ...draft, printedPage: event.target.value })}
          className="h-7 w-16 tabular-nums"
        />
      </div>
      {alreadyAdded ? (
        <p className="text-xs text-muted-foreground">You already added a photo of this page.</p>
      ) : null}
      {draft.isBookPage && !draft.place ? (
        <p className="text-xs text-muted-foreground">
          This page was not found in the book. The photo will be saved at your current page.
        </p>
      ) : null}
      {draft.isBookPage && draft.passages.length === 0 && !draft.notes ? (
        <p className="text-xs text-muted-foreground">No markings found on this page.</p>
      ) : null}
      {draft.passages.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {draft.passages.map((passage) => (
            <li key={passage.id} className="flex items-start gap-1">
              <div className="min-w-0 flex-1">
                <p
                  className={cn("px-2.5 py-1.5 text-sm", {
                    "bg-foreground/[0.04] italic": passage.match,
                    "text-muted-foreground": !passage.match,
                  })}
                >
                  “{passage.match?.text ?? passage.quote}”
                </p>
                {passage.match ? null : (
                  <p className="px-2.5 text-xs text-muted-foreground">
                    Not found in the book. Saved as a quote only.
                  </p>
                )}
                {passage.note !== null ? (
                  <Textarea
                    aria-label={`Note on “${passage.match?.text ?? passage.quote}”`}
                    rows={1}
                    disabled={disabled}
                    value={passage.note}
                    onChange={(event) =>
                      onChange({
                        ...draft,
                        passages: draft.passages.map((current) =>
                          current.id === passage.id
                            ? { ...current, note: event.target.value }
                            : current,
                        ),
                      })
                    }
                    className="min-h-0 resize-none rounded-none border-transparent py-1.5 shadow-none hover:bg-foreground/[0.02] focus-visible:border-transparent focus-visible:bg-foreground/[0.02] focus-visible:ring-0 dark:bg-transparent"
                  />
                ) : null}
              </div>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="Leave out this passage"
                disabled={disabled}
                onClick={() =>
                  onChange({
                    ...draft,
                    passages: draft.passages.filter(({ id }) => id !== passage.id),
                  })
                }
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {draft.notes || !draft.isBookPage ? (
        <Textarea
          aria-label="Notes from this photo"
          disabled={disabled}
          value={draft.notes}
          onChange={(event) => onChange({ ...draft, notes: event.target.value })}
        />
      ) : null}
    </>
  );
}

export function PhotoImportCard({
  item,
  alreadyAdded,
  disabled,
  onChange,
  onRemove,
  onRetry,
}: {
  item: PhotoImportItem;
  alreadyAdded: boolean;
  disabled: boolean;
  onChange: (draft: PhotoDraft) => void;
  onRemove: () => void;
  onRetry: () => void;
}) {
  const url = useBlobObjectUrl(item.photo, item.photo ? item.id : null);
  return (
    <li className="relative flex gap-4" data-testid="photo-import-card">
      <div className="h-28 w-21 shrink-0 overflow-hidden rounded-sm bg-muted">
        {url ? (
          <img
            src={url}
            alt={item.file.name}
            className="size-full rounded-sm object-cover object-top outline-1 -outline-offset-1 outline-foreground/10"
          />
        ) : null}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        {item.draft ? (
          <DraftEditor
            draft={item.draft}
            alreadyAdded={alreadyAdded}
            disabled={disabled}
            onChange={onChange}
          />
        ) : item.error ? (
          <div role="alert" className="flex flex-col items-start gap-2 pr-8">
            <p>{item.error}</p>
            {item.canRetry ? (
              <Button variant="secondary" size="sm" onClick={onRetry}>
                Try again
              </Button>
            ) : (
              <p className="max-w-full truncate text-xs text-muted-foreground">{item.file.name}</p>
            )}
          </div>
        ) : (
          <p role="status" className="animate-pulse text-muted-foreground">
            Reading photo…
          </p>
        )}
      </div>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={`Remove ${item.file.name}`}
        className="absolute top-0 right-0"
        disabled={disabled}
        onClick={onRemove}
      >
        <X />
      </Button>
    </li>
  );
}
