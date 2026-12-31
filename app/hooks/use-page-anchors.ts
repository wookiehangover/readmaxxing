import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useSyncListener } from "~/hooks/use-sync-listener";
import { useWorkspace } from "~/lib/context/workspace-context";
import {
  buildPrintedPageMap,
  positionOfPrintedPage,
  type PrintedPageMap,
} from "~/lib/page-anchors/printed-pages";
import type { PageAnchor } from "~/lib/page-anchors/page-anchor-types";
import { hydratePageAnchorsRequested } from "~/lib/themis/page-anchors/page-anchors-slice";
import { useAppStore } from "~/lib/themis/provider";

export function usePageAnchors(bookId: string): {
  anchors: readonly PageAnchor[];
  printedPages: PrintedPageMap | null;
} {
  const store = useAppStore();
  const syncVersion = useSyncListener(["page_anchor"]);
  const anchors = store.pageAnchorsSelectors.selectPageAnchorsByBook.useValue(bookId);
  const isPdf = store.booksSelectors.selectBookById.useValue(bookId)?.format === "pdf";

  useEffect(() => {
    store.dispatch(hydratePageAnchorsRequested(bookId));
  }, [bookId, store, syncVersion]);

  const printedPages = useMemo(() => buildPrintedPageMap(anchors, isPdf), [anchors, isPdf]);
  return { anchors, printedPages };
}

export function useBookLocation(bookId: string) {
  const workspace = useWorkspace();
  return useSyncExternalStore(
    workspace.subscribeReadingLocations,
    () => workspace.getReadingLocation(bookId),
    () => null,
  );
}

export function targetAtPosition(position: number, isPdf: boolean): string {
  return isPdf ? `page:${Math.floor(position)}` : `position:${position.toFixed(4)}`;
}

export function printedPageTarget(
  anchors: readonly PageAnchor[],
  map: PrintedPageMap,
  printedPage: number,
  isPdf: boolean,
): { target: string; position: number } {
  const position = positionOfPrintedPage(map, printedPage);
  const exact = anchors.find(
    (anchor) => anchor.printedPage === printedPage && Math.abs(anchor.position - position) < 1e-6,
  );
  return { target: exact?.target ?? targetAtPosition(position, isPdf), position };
}
