import { useState, type FormEvent, type ReactNode } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { useReadingRail } from "~/components/reading-shell/reading-rail-context";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  printedPageTarget,
  targetAtPosition,
  useBookLocation,
  usePageAnchors,
} from "~/hooks/use-page-anchors";
import { useWorkspace } from "~/lib/context/workspace-context";
import { calibratesPages, type PageAnchor } from "~/lib/page-anchors/page-anchor-types";
import { parsePrintedPage, printedPageAt } from "~/lib/page-anchors/printed-pages";
import {
  deletePageAnchorRequested,
  savePageAnchorRequested,
} from "~/lib/themis/page-anchors/page-anchors-slice";
import { useAppStore } from "~/lib/themis/provider";

function PageNumberForm({
  id,
  label,
  action,
  initialValue = "",
  autoFocus = false,
  onSubmit,
}: {
  id: string;
  label: ReactNode;
  action: string;
  initialValue?: string;
  autoFocus?: boolean;
  onSubmit: (page: number) => void;
}) {
  const [value, setValue] = useState(initialValue);
  const page = parsePrintedPage(value);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (page !== undefined) onSubmit(page);
  };
  return (
    <form onSubmit={submit} className="flex items-center gap-2">
      <Label htmlFor={id} className="flex-1 font-normal">
        {label}
      </Label>
      <Input
        id={id}
        inputMode="numeric"
        autoComplete="off"
        autoFocus={autoFocus}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        className="w-18 tabular-nums"
      />
      <Button type="submit" variant="secondary" className="w-14" disabled={page === undefined}>
        {action}
      </Button>
    </form>
  );
}

export function PrintedPagesDialog({ bookId, onClose }: { bookId: string; onClose: () => void }) {
  const store = useAppStore();
  const { navigateInCluster } = useWorkspace();
  const { mobile, setActiveTab } = useReadingRail();
  const { anchors, printedPages } = usePageAnchors(bookId);
  const position = useBookLocation(bookId)?.position;
  const isPdf = store.booksSelectors.selectBookById.useValue(bookId)?.format === "pdf";
  const calibrated = anchors.filter(calibratesPages);
  const estimate = printedPages && position ? printedPageAt(printedPages, position.start) : null;
  const reportFailure = () => toast.error("Could not save the page number. Try again.");

  const calibrate = (printedPage: number) => {
    if (!position) return;
    const existing = calibrated.find(
      (anchor) =>
        anchor.kind === "calibration" && Math.abs(anchor.position - position.start) < 1e-3,
    );
    const now = Date.now();
    const anchor: PageAnchor = existing
      ? { ...existing, printedPage }
      : {
          id: crypto.randomUUID(),
          bookId,
          kind: "calibration",
          target: targetAtPosition(position.start, isPdf),
          position: position.start,
          printedPage,
          createdAt: now,
          updatedAt: now,
        };
    store.dispatch(savePageAnchorRequested({ anchor }, onClose, reportFailure));
  };

  const goTo = (printedPage: number) => {
    if (!printedPages) return;
    const { target } = printedPageTarget(anchors, printedPages, printedPage, isPdf);
    onClose();
    if (mobile) setActiveTab("Read");
    void navigateInCluster(bookId, target);
  };

  const remove = (anchor: PageAnchor) => {
    store.dispatch(
      anchor.kind === "calibration"
        ? deletePageAnchorRequested(bookId, anchor.id, undefined, reportFailure)
        : savePageAnchorRequested(
            { anchor: { ...anchor, printedPage: undefined } },
            undefined,
            reportFailure,
          ),
    );
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent onKeyDown={(event) => event.stopPropagation()}>
        <DialogHeader>
          <DialogTitle>Printed pages</DialogTitle>
          <DialogDescription>
            {calibrated.length === 0
              ? "Enter the page number from your printed copy that matches the top of this page."
              : calibrated.length === 1
                ? "Match one more page, far from the first, for a closer estimate."
                : "Match more pages wherever the numbers drift."}
          </DialogDescription>
        </DialogHeader>
        {printedPages ? (
          <PageNumberForm
            id="printed-page-target"
            label="Go to printed page"
            action="Go"
            autoFocus
            onSubmit={goTo}
          />
        ) : null}
        {position ? (
          <PageNumberForm
            key={position.start}
            id="printed-page-here"
            label="This page is printed page"
            action="Save"
            autoFocus={!printedPages}
            initialValue={estimate === null ? "" : String(estimate)}
            onSubmit={calibrate}
          />
        ) : null}
        {calibrated.length > 0 ? (
          <div className="flex flex-col gap-1.5">
            <h3 className="text-xs text-muted-foreground">Matched pages</h3>
            <ul className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
              {calibrated.map((anchor) => (
                <li
                  key={anchor.id}
                  className="flex items-center gap-0.5 rounded-md bg-muted pl-2 text-xs tabular-nums"
                >
                  {anchor.printedPage}
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Remove match for printed page ${anchor.printedPage}`}
                    onClick={() => remove(anchor)}
                  >
                    <X />
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
