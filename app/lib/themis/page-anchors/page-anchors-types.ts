import type { Collection } from "@augmentcode/themis/utils/collections/collection-utils";

import type { TaggedError } from "~/lib/errors";
import type { PageAnchor } from "~/lib/page-anchors/page-anchor-types";

export type PageAnchorCompletedCallback = () => void;
export type PageAnchorFailedCallback = (error: string) => void;

export interface PageAnchorsState {
  collection: Collection<PageAnchor, "id">;
  errorsByBookId: Record<string, TaggedError>;
}
