import type { PersistentLocator } from "@readmaxxing/epub-successor";
import { spineIndexFromCfi } from "~/lib/epub/successor-reader-adapter";

interface SectionSpan {
  readonly spineIndex: number;
  readonly start: number;
  readonly size: number;
}

export type BookPositionMap = readonly SectionSpan[];

export const BOOK_POSITION_TARGET = /^position:(\d+(?:\.\d+)?)$/;

export function buildBookPositionMap(positions: readonly PersistentLocator[]): BookPositionMap {
  const sizes = new Map<number, number>();
  for (const position of positions) {
    const spineIndex = position.locations.cfi ? spineIndexFromCfi(position.locations.cfi) : null;
    if (spineIndex !== null) sizes.set(spineIndex, (sizes.get(spineIndex) ?? 0) + 1);
  }
  let start = 1;
  return [...sizes]
    .sort(([left], [right]) => left - right)
    .map(([spineIndex, size]) => {
      const span = { spineIndex, start, size };
      start += size;
      return span;
    });
}

export function bookPositionAt(
  map: BookPositionMap,
  spineIndex: number,
  fraction: number,
): number | null {
  const last = map.at(-1);
  if (!last) return null;
  const span = map.find((candidate) => candidate.spineIndex >= spineIndex);
  if (!span) return last.start + last.size;
  if (span.spineIndex > spineIndex) return span.start;
  return span.start + Math.max(0, Math.min(1, fraction)) * span.size;
}

export function locateBookPosition(
  map: BookPositionMap,
  position: number,
): { readonly spineIndex: number; readonly fraction: number } | null {
  const span = map.filter((candidate) => candidate.start <= position).at(-1) ?? map[0];
  if (!span) return null;
  return {
    spineIndex: span.spineIndex,
    fraction: Math.max(0, Math.min(0.999, (position - span.start) / span.size)),
  };
}
