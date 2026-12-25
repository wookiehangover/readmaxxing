import { useEffect, useRef } from "react";
import type { PageSheet, PageSheetView } from "@readmaxxing/epub-successor";

const MOUNT_DELAY_MS = 60;

interface EpubSectionPagesProps {
  sheet: PageSheet;
  spineIndex: number;
  startPage: number;
  pageCount: number;
  tileWidth: number;
  tileHeight: number;
  gap: number;
  top: number;
  inlineStart: number;
}

export function EpubSectionPages({
  sheet,
  spineIndex,
  startPage,
  pageCount,
  tileWidth,
  tileHeight,
  gap,
  top,
  inlineStart,
}: EpubSectionPagesProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<PageSheetView | null>(null);
  const scale = tileWidth / sheet.geometry.width;
  const window = { startPage, pageCount, gap: gap / scale };
  const windowRef = useRef(window);
  windowRef.current = window;

  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      const host = hostRef.current;
      if (!host) return;
      sheet
        .mount(spineIndex, { host, window: windowRef.current, signal: controller.signal })
        .then((view) => {
          if (controller.signal.aborted) {
            view.destroy();
            return;
          }
          viewRef.current = view;
          view.show(windowRef.current);
        })
        .catch((error: unknown) => {
          if (!(error instanceof DOMException && error.name === "AbortError"))
            console.error("Failed to render contact sheet pages", error);
        });
    }, MOUNT_DELAY_MS);
    return () => {
      clearTimeout(timeout);
      controller.abort();
      viewRef.current?.destroy();
      viewRef.current = null;
    };
  }, [sheet, spineIndex]);

  useEffect(() => {
    viewRef.current?.show({ startPage, pageCount, gap: gap / scale });
  }, [startPage, pageCount, gap, scale]);

  return (
    <div
      className="absolute overflow-hidden"
      style={{
        top,
        insetInlineStart: inlineStart,
        width: pageCount * (tileWidth + gap) - gap,
        height: tileHeight,
      }}
    >
      <div
        ref={hostRef}
        dir="ltr"
        className="absolute top-0"
        style={{
          transform: `scale(${scale})`,
          ...(sheet.direction === "rtl"
            ? { right: 0, transformOrigin: "top right" }
            : { left: 0, transformOrigin: "top left" }),
        }}
      />
    </div>
  );
}
