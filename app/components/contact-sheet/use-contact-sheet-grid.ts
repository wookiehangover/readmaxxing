import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type {
  ContactSheetGrid,
  ContactSheetPage,
  ContactSheetWindow,
} from "~/components/contact-sheet/contact-sheet-types";

const TILE_WIDTHS = [104, 152, 216, 304] as const;
const COMPACT_TILE_SCALE = 0.75;
const DEFAULT_ZOOM = 1;
const CAPTION_HEIGHT = 24;
const OVERSCAN_ROWS = 2;

function gridFor(width: number, zoom: number, aspectRatio: number): ContactSheetGrid {
  const compact = width < 640;
  const gap = compact ? 12 : 20;
  const paddingInline = compact ? 16 : 32;
  const available = Math.max(1, width - paddingInline * 2);
  const target = TILE_WIDTHS[zoom]! * (compact ? COMPACT_TILE_SCALE : 1);
  const columns = Math.max(1, Math.round((available + gap) / (target + gap)));
  const tileWidth = Math.max(1, Math.floor((available - gap * (columns - 1)) / columns));
  const tileHeight = Math.round(tileWidth / aspectRatio);
  return {
    columns,
    tileWidth,
    tileHeight,
    gap,
    paddingInline: Math.floor((width - columns * tileWidth - (columns - 1) * gap) / 2),
    paddingBlock: compact ? 12 : 20,
    rowHeight: tileHeight + CAPTION_HEIGHT + (compact ? 8 : 12),
  };
}

interface ScrollAnchor {
  readonly key: string;
  readonly offset: number;
}

export function useContactSheetGrid({
  pages,
  aspectRatio,
  currentIndex,
}: {
  pages: readonly ContactSheetPage[];
  aspectRatio: number;
  currentIndex: number;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(DEFAULT_ZOOM);
  const [topRow, setTopRow] = useState(0);
  const anchorRef = useRef<ScrollAnchor | null>(null);
  const appliedScrollTopRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const update = () => setSize({ width: scroller.clientWidth, height: scroller.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, []);

  const grid = useMemo(
    () => gridFor(size.width, zoom, aspectRatio),
    [size.width, zoom, aspectRatio],
  );
  const indexByKey = useMemo(() => new Map(pages.map((page, index) => [page.key, index])), [pages]);
  const rowCount = Math.ceil(pages.length / grid.columns);
  const contentHeight = grid.paddingBlock * 2 + rowCount * grid.rowHeight;

  const syncTopRow = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    setTopRow(
      Math.max(0, Math.floor((scroller.scrollTop - grid.paddingBlock + 1) / grid.rowHeight)),
    );
  }, [grid]);

  const scrollTo = useCallback(
    (top: number) => {
      const scroller = scrollerRef.current;
      if (!scroller) return;
      scroller.scrollTop = top;
      appliedScrollTopRef.current = scroller.scrollTop;
      syncTopRow();
    },
    [syncTopRow],
  );

  const rowTop = useCallback(
    (index: number) => grid.paddingBlock + Math.floor(index / grid.columns) * grid.rowHeight,
    [grid],
  );

  const currentKey = pages[currentIndex]?.key;
  useLayoutEffect(() => {
    if (size.height === 0) return;
    const anchor = anchorRef.current;
    const anchorIndex = anchor ? indexByKey.get(anchor.key) : undefined;
    if (anchor && anchorIndex !== undefined) {
      scrollTo(rowTop(anchorIndex) - anchor.offset);
      return;
    }
    const index = currentKey === undefined ? undefined : indexByKey.get(currentKey);
    if (index === undefined) return;
    scrollTo(rowTop(index) - Math.max(0, (size.height - grid.rowHeight) / 2));
  }, [currentKey, grid, indexByKey, rowTop, scrollTo, size.height]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const handleScroll = () => {
      syncTopRow();
      const applied = appliedScrollTopRef.current;
      if (applied !== null && Math.abs(applied - scroller.scrollTop) < 1) return;
      appliedScrollTopRef.current = null;
      const row = Math.max(
        0,
        Math.floor((scroller.scrollTop - grid.paddingBlock + 1) / grid.rowHeight),
      );
      const index = Math.min(pages.length - 1, row * grid.columns);
      const key = pages[index]?.key;
      if (key !== undefined)
        anchorRef.current = { key, offset: rowTop(index) - scroller.scrollTop };
    };
    scroller.addEventListener("scroll", handleScroll, { passive: true });
    return () => scroller.removeEventListener("scroll", handleScroll);
  }, [grid, pages, rowTop, syncTopRow]);

  const pinPage = useCallback(
    (index: number, offset: number) => {
      const key = pages[index]?.key;
      if (key === undefined) return;
      anchorRef.current = { key, offset };
      scrollTo(rowTop(index) - offset);
    },
    [pages, rowTop, scrollTo],
  );

  const revealPage = useCallback(
    (index: number) => {
      const scroller = scrollerRef.current;
      if (!scroller) return;
      const offset = rowTop(index) - scroller.scrollTop;
      const maximum = Math.max(grid.paddingBlock, scroller.clientHeight - grid.rowHeight);
      pinPage(index, Math.min(maximum, Math.max(grid.paddingBlock, offset)));
    },
    [grid, pinPage, rowTop],
  );

  const pinPageToTop = useCallback(
    (index: number) => pinPage(index, grid.paddingBlock),
    [grid, pinPage],
  );

  const visibleRows = Math.ceil(size.height / grid.rowHeight) + 1;
  const visibleWindow: ContactSheetWindow = {
    ...grid,
    firstRow: size.height === 0 ? 0 : Math.max(0, topRow - OVERSCAN_ROWS),
    lastRow: size.height === 0 ? 0 : Math.min(rowCount, topRow + visibleRows + OVERSCAN_ROWS),
    rowPoolSize: visibleRows + OVERSCAN_ROWS * 2,
  };

  return {
    scrollerRef,
    contentHeight,
    visibleWindow,
    topRow,
    rowsPerView: Math.max(1, Math.floor(size.height / grid.rowHeight)),
    revealPage,
    pinPageToTop,
    zoomIn: zoom < TILE_WIDTHS.length - 1 ? () => setZoom(zoom + 1) : undefined,
    zoomOut: zoom > 0 ? () => setZoom(zoom - 1) : undefined,
  };
}
