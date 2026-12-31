import { calibratesPages, type PageAnchor } from "~/lib/page-anchors/page-anchor-types";

interface CalibrationPoint {
  readonly position: number;
  readonly printedPage: number;
}

export interface PrintedPageMap {
  readonly points: readonly CalibrationPoint[];
  readonly slope: number;
}

const MIN_SPAN_FOR_MEASURED_SLOPE = 20;
const TYPICAL_PAGES_PER_POSITION = 1.4;
const TYPICAL_WEIGHT = 40;
const EPSILON = 1e-6;

function agrees(left: CalibrationPoint, right: CalibrationPoint): boolean {
  return (
    Math.sign(left.position - right.position) === Math.sign(left.printedPage - right.printedPage)
  );
}

export function buildPrintedPageMap(
  anchors: readonly PageAnchor[],
  fixedLayout: boolean,
): PrintedPageMap | null {
  const points: CalibrationPoint[] = [];
  const newestFirst = anchors
    .filter(calibratesPages)
    .sort((left, right) => right.updatedAt - left.updatedAt);
  for (const anchor of newestFirst) {
    const point = { position: anchor.position, printedPage: anchor.printedPage! };
    if (points.every((accepted) => agrees(accepted, point))) points.push(point);
  }
  points.sort((left, right) => left.position - right.position);
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return null;

  const span = last.printedPage - first.printedPage;
  const slope =
    span >= MIN_SPAN_FOR_MEASURED_SLOPE
      ? span / (last.position - first.position)
      : fixedLayout
        ? 1
        : (last.printedPage + TYPICAL_PAGES_PER_POSITION * TYPICAL_WEIGHT) /
          (last.position + TYPICAL_WEIGHT);
  return { points, slope };
}

function interpolate(
  map: PrintedPageMap,
  value: number,
  from: keyof CalibrationPoint,
  to: keyof CalibrationPoint,
  slope: number,
): number {
  const first = map.points[0]!;
  const last = map.points.at(-1)!;
  if (value <= first[from]) return first[to] + (value - first[from]) * slope;
  if (value >= last[from]) return last[to] + (value - last[from]) * slope;
  const next = map.points.findIndex((point) => point[from] >= value);
  const right = map.points[next]!;
  const left = map.points[next - 1]!;
  const fraction = (value - left[from]) / (right[from] - left[from]);
  return left[to] + fraction * (right[to] - left[to]);
}

export function printedPageAt(map: PrintedPageMap, position: number): number | null {
  const page = Math.floor(
    interpolate(map, position, "position", "printedPage", map.slope) + EPSILON,
  );
  return page >= 1 ? page : null;
}

export function positionOfPrintedPage(map: PrintedPageMap, printedPage: number): number {
  return Math.max(1, interpolate(map, printedPage, "printedPage", "position", 1 / map.slope));
}

export function printedPageRange(
  map: PrintedPageMap,
  position: number,
  endPosition: number,
): { readonly first: number; readonly last: number } | null {
  const last = printedPageAt(map, Math.max(position, endPosition - 1e-3));
  if (last === null) return null;
  return { first: Math.min(last, printedPageAt(map, position) ?? 1), last };
}

export function parsePrintedPage(value: string): number | undefined {
  const page = Number(value.trim());
  return Number.isInteger(page) && page >= 1 && page <= 99_999 ? page : undefined;
}
