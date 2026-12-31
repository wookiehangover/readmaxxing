export type PageAnchorKind = "matched_photo" | "photo" | "calibration";

export interface PageAnchor {
  id: string;
  bookId: string;
  kind: PageAnchorKind;
  target: string;
  position: number;
  printedPage?: number;
  text?: string;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}

export function hasPhoto(anchor: PageAnchor): boolean {
  return anchor.kind !== "calibration";
}

export function calibratesPages(anchor: PageAnchor): boolean {
  return anchor.kind !== "photo" && anchor.printedPage !== undefined;
}
