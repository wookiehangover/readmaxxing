import { filterItems, getItem } from "@augmentcode/themis/utils/collections/collection-utils";

import type { PageAnchor } from "~/lib/page-anchors/page-anchor-types";
import type { AppStoreCore } from "~/lib/themis/store";

export function createPageAnchorsSelectors(store: AppStoreCore) {
  return {
    selectPageAnchorsByBook: store.createSelector((state, bookId: string) =>
      filterItems(
        state.pageAnchors.collection,
        (anchor): anchor is PageAnchor => anchor.bookId === bookId,
      ).sort((left, right) => left.position - right.position),
    ),
    selectPageAnchorById: store.createSelector((state, anchorId: string) =>
      getItem(state.pageAnchors.collection, anchorId),
    ),
  };
}
