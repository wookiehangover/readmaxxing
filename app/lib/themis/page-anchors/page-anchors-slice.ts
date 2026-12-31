import {
  addItems,
  createCollection,
  filterCollection,
  removeItem,
  upsertItem,
} from "@augmentcode/themis/utils/collections/collection-utils";
import { createAction } from "@augmentcode/themis/utils/store/create-action";
import { createReducer } from "@augmentcode/themis/utils/store/create-reducer";

import type { TaggedError } from "~/lib/errors";
import type { PageAnchor } from "~/lib/page-anchors/page-anchor-types";
import type { NewPageAnchor } from "~/lib/stores/page-anchor-store";
import type {
  PageAnchorCompletedCallback,
  PageAnchorFailedCallback,
  PageAnchorsState,
} from "~/lib/themis/page-anchors/page-anchors-types";

export const hydratePageAnchorsRequested = createAction<[bookId: string]>(
  "pageAnchors/hydrateRequested",
);
export const pageAnchorsHydrated =
  createAction<[bookId: string, anchors: PageAnchor[]]>("pageAnchors/hydrated");
export const savePageAnchorRequested = createAction<
  [
    anchor: NewPageAnchor,
    onCompleted?: PageAnchorCompletedCallback,
    onFailed?: PageAnchorFailedCallback,
  ]
>("pageAnchors/saveRequested");
export const pageAnchorSaved = createAction<[anchor: PageAnchor]>("pageAnchors/saved");
export const deletePageAnchorRequested = createAction<
  [
    bookId: string,
    anchorId: string,
    onCompleted?: PageAnchorCompletedCallback,
    onFailed?: PageAnchorFailedCallback,
  ]
>("pageAnchors/deleteRequested");
export const pageAnchorDeleted = createAction<[anchorId: string]>("pageAnchors/deleted");
export const pageAnchorsFailed =
  createAction<[bookId: string, error: TaggedError]>("pageAnchors/failed");

export const pageAnchorsInitialState: PageAnchorsState = {
  collection: createCollection<PageAnchor, "id">("id"),
  errorsByBookId: {},
};

const reducer = createReducer<PageAnchorsState>(pageAnchorsInitialState);

reducer.with(pageAnchorsHydrated, (state, { payload: [bookId, anchors] }) => {
  const { [bookId]: _, ...errorsByBookId } = state.errorsByBookId;
  const others = filterCollection(
    state.collection,
    (anchor): anchor is PageAnchor => anchor.bookId !== bookId,
  );
  return { ...state, collection: addItems(others, anchors), errorsByBookId };
});
reducer.with(pageAnchorSaved, (state, { payload: [anchor] }) => ({
  ...state,
  collection: upsertItem(state.collection, anchor),
}));
reducer.with(pageAnchorDeleted, (state, { payload: [anchorId] }) => ({
  ...state,
  collection: removeItem(state.collection, anchorId),
}));
reducer.with(pageAnchorsFailed, (state, { payload: [bookId, error] }) => ({
  ...state,
  errorsByBookId: { ...state.errorsByBookId, [bookId]: error },
}));

export const pageAnchorsReducer = reducer;
