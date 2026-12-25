import { call, put, takeEvery } from "typed-redux-saga";

import { removePhotoFromNotebook } from "~/lib/annotations/remove-highlight-from-notebook";
import { toTaggedError } from "~/lib/errors";
import { PageAnchorService, type NewPageAnchor } from "~/lib/stores/page-anchor-store";
import { notebookSaved } from "~/lib/themis/annotations/annotations-slice";
import {
  deletePageAnchorRequested,
  hydratePageAnchorsRequested,
  pageAnchorDeleted,
  pageAnchorSaved,
  pageAnchorsFailed,
  pageAnchorsHydrated,
  savePageAnchorRequested,
} from "~/lib/themis/page-anchors/page-anchors-slice";
import type {
  PageAnchorCompletedCallback,
  PageAnchorFailedCallback,
} from "~/lib/themis/page-anchors/page-anchors-types";

async function loadPageAnchors(bookId: string) {
  return PageAnchorService.getByBook(bookId);
}

async function persistPageAnchor(anchor: NewPageAnchor) {
  return PageAnchorService.save(anchor);
}

async function persistPageAnchorDeletion(anchorId: string) {
  return PageAnchorService.delete(anchorId);
}

function notifyCompleted(callback: PageAnchorCompletedCallback | undefined) {
  callback?.();
}

function notifyFailed(callback: PageAnchorFailedCallback | undefined, error: string) {
  callback?.(error);
}

export function* hydratePageAnchorsSaga(action: ReturnType<typeof hydratePageAnchorsRequested>) {
  const [bookId] = action.payload;
  try {
    yield* put(pageAnchorsHydrated(bookId, yield* call(loadPageAnchors, bookId)));
  } catch (error) {
    yield* put(pageAnchorsFailed(bookId, toTaggedError(error)));
  }
}

export function* savePageAnchorSaga(action: ReturnType<typeof savePageAnchorRequested>) {
  const [anchor, onCompleted, onFailed] = action.payload;
  try {
    yield* put(pageAnchorSaved(yield* call(persistPageAnchor, anchor)));
    yield* call(notifyCompleted, onCompleted);
  } catch (error) {
    const taggedError = toTaggedError(error);
    yield* put(pageAnchorsFailed(anchor.anchor.bookId, taggedError));
    yield* call(notifyFailed, onFailed, taggedError.message);
  }
}

export function* deletePageAnchorSaga(action: ReturnType<typeof deletePageAnchorRequested>) {
  const [bookId, anchorId, onCompleted, onFailed] = action.payload;
  try {
    yield* call(persistPageAnchorDeletion, anchorId);
    yield* put(pageAnchorDeleted(anchorId));
    const notebook = yield* call(removePhotoFromNotebook, bookId, anchorId);
    if (notebook) yield* put(notebookSaved(notebook));
    yield* call(notifyCompleted, onCompleted);
  } catch (error) {
    const taggedError = toTaggedError(error);
    yield* put(pageAnchorsFailed(bookId, taggedError));
    yield* call(notifyFailed, onFailed, taggedError.message);
  }
}

export function* pageAnchorsSaga() {
  yield* takeEvery(hydratePageAnchorsRequested, hydratePageAnchorsSaga);
  yield* takeEvery(savePageAnchorRequested, savePageAnchorSaga);
  yield* takeEvery(deletePageAnchorRequested, deletePageAnchorSaga);
}
