import { useState } from "react";
import { NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import { PagePhotoImage, photoLabel } from "~/components/page-photos/page-photo-image";
import { PagePhotoViewer } from "~/components/page-photos/page-photo-viewer";
import type { PagePhotoAttrs } from "~/lib/editor/tiptap-page-photo-node";
import { useAppStore } from "~/lib/themis/provider";

export function PagePhotoNodeView({ node }: ReactNodeViewProps) {
  const { anchorId, printedPage } = node.attrs as PagePhotoAttrs;
  const [open, setOpen] = useState(false);
  const anchor = useAppStore().pageAnchorsSelectors.selectPageAnchorById.useValue(anchorId);
  const label = photoLabel(anchor ? anchor.printedPage : printedPage);

  return (
    <NodeViewWrapper className="mt-6 mb-3" contentEditable={false} data-page-photo={anchorId}>
      <button
        type="button"
        data-drag-handle
        disabled={!anchor}
        onClick={() => setOpen(true)}
        aria-label={`Open photo, ${label}`}
        className="group/photo flex w-full items-center gap-3 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <PagePhotoImage
          anchorId={anchorId}
          alt=""
          className="h-20 w-15 shrink-0 rounded-sm object-cover object-top outline-1 -outline-offset-1 outline-foreground/10"
        />
        <span className="text-xs text-muted-foreground transition-colors group-hover/photo:text-foreground">
          {label}
        </span>
      </button>
      {open && anchor ? (
        <PagePhotoViewer
          bookId={anchor.bookId}
          initialId={anchor.id}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </NodeViewWrapper>
  );
}
