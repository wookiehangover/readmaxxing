import { useEffect, useId, useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import { ChevronDown, X, ZoomIn, ZoomOut } from "lucide-react";
import {
  chapterAtPage,
  type ContactSheetChapter,
  type ContactSheetPage,
  type ContactSheetWindow,
} from "~/components/contact-sheet/contact-sheet-types";
import { useContactSheetGrid } from "~/components/contact-sheet/use-contact-sheet-grid";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { cn } from "~/lib/utils";

interface ContactSheetProps {
  pages: readonly ContactSheetPage[];
  chapters: readonly ContactSheetChapter[];
  currentIndex: number;
  aspectRatio: number;
  direction?: "ltr" | "rtl";
  onSelect: (index: number) => void;
  onClose: () => void;
  children: (visibleWindow: ContactSheetWindow) => ReactNode;
}

export function ContactSheet({
  pages,
  chapters,
  currentIndex,
  aspectRatio,
  direction = "ltr",
  onSelect,
  onClose,
  children,
}: ContactSheetProps) {
  const id = useId();
  const [cursorKey, setCursorKey] = useState<string | null>(null);
  const {
    scrollerRef,
    contentHeight,
    visibleWindow,
    topRow,
    rowsPerView,
    revealPage,
    pinPageToTop,
    zoomIn,
    zoomOut,
  } = useContactSheetGrid({ pages, aspectRatio, currentIndex });
  const { columns, tileWidth, tileHeight, gap, rowHeight, paddingInline, paddingBlock } =
    visibleWindow;

  useEffect(() => {
    scrollerRef.current?.focus({ preventScroll: true });
  }, [scrollerRef]);

  const keyedCursor = cursorKey ? pages.findIndex((page) => page.key === cursorKey) : -1;
  const cursorIndex = keyedCursor >= 0 ? keyedCursor : currentIndex;
  const chapterStarts = useMemo(() => {
    const starts = new Map<number, string>();
    for (const chapter of chapters) {
      if (!starts.has(chapter.pageIndex)) starts.set(chapter.pageIndex, chapter.label);
    }
    return starts;
  }, [chapters]);
  const cursorInTopRow = Math.floor(cursorIndex / columns) === topRow;
  const visibleChapter = chapterAtPage(chapters, cursorInTopRow ? cursorIndex : topRow * columns);

  const moveCursor = (index: number) => {
    const next = Math.min(pages.length - 1, Math.max(0, index));
    setCursorKey(pages[next]?.key ?? null);
    revealPage(next);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.target !== scrollerRef.current) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const forward = direction === "rtl" ? -1 : 1;
    const steps: Record<string, () => void> = {
      ArrowRight: () => moveCursor(cursorIndex + forward),
      ArrowLeft: () => moveCursor(cursorIndex - forward),
      ArrowDown: () => {
        if (cursorIndex + columns < pages.length) moveCursor(cursorIndex + columns);
      },
      ArrowUp: () => {
        if (cursorIndex >= columns) moveCursor(cursorIndex - columns);
      },
      PageDown: () => moveCursor(cursorIndex + columns * rowsPerView),
      PageUp: () => moveCursor(cursorIndex - columns * rowsPerView),
      Home: () => moveCursor(0),
      End: () => moveCursor(pages.length - 1),
      Enter: () => onSelect(cursorIndex),
      " ": () => onSelect(cursorIndex),
    };
    const step = steps[event.key];
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    step();
  };

  const firstPage = visibleWindow.firstRow * columns;
  const visiblePages = pages.slice(firstPage, visibleWindow.lastRow * columns);

  return (
    <section
      aria-label="Contact sheet"
      className="bg-muted animate-in fade-in-0 absolute inset-0 z-20 flex flex-col duration-150"
      onKeyDown={handleKeyDown}
    >
      <div className="flex h-11 shrink-0 items-center gap-1 px-2 md:px-6">
        <div className="min-w-0 flex-1">
          {chapters.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<Button variant="ghost" size="sm" className="max-w-full" />}
                aria-label="Jump to chapter"
              >
                <span className="truncate">{visibleChapter?.label ?? "Chapters"}</span>
                <ChevronDown className="text-muted-foreground" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="max-h-80 w-64 overflow-y-auto">
                {chapters.map((chapter, index) => (
                  <DropdownMenuItem
                    key={`${index}:${chapter.label}`}
                    onClick={() => {
                      setCursorKey(pages[chapter.pageIndex]?.key ?? null);
                      pinPageToTop(chapter.pageIndex);
                    }}
                  >
                    <span className="min-w-0 flex-1 truncate">{chapter.label}</span>
                    <span className="text-muted-foreground tabular-nums">
                      {pages[chapter.pageIndex]?.label}
                    </span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Smaller pages"
          disabled={!zoomOut}
          onClick={zoomOut}
        >
          <ZoomOut />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Larger pages"
          disabled={!zoomIn}
          onClick={zoomIn}
        >
          <ZoomIn />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Close contact sheet" onClick={onClose}>
          <X />
        </Button>
      </div>
      <div
        ref={scrollerRef}
        role="listbox"
        aria-label="Pages"
        aria-activedescendant={`${id}-${cursorIndex}`}
        tabIndex={0}
        dir={direction}
        className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain outline-none [overflow-anchor:none]"
      >
        <div role="presentation" className="relative" style={{ height: contentHeight }}>
          {visiblePages.map((page, offset) => {
            const index = firstPage + offset;
            const chapter = chapterStarts.get(index);
            const isCurrent = index === currentIndex;
            return (
              <div
                key={page.key}
                id={`${id}-${index}`}
                role="option"
                aria-selected={index === cursorIndex}
                aria-current={isCurrent ? "page" : undefined}
                aria-posinset={index + 1}
                aria-setsize={pages.length}
                aria-label={[page.label && `Page ${page.label}`, chapter]
                  .filter(Boolean)
                  .join(", ")}
                className="group/page absolute cursor-pointer"
                style={{
                  insetInlineStart: paddingInline + (index % columns) * (tileWidth + gap),
                  top: paddingBlock + Math.floor(index / columns) * rowHeight,
                  width: tileWidth,
                }}
                onClick={() => onSelect(index)}
              >
                <div
                  className={cn(
                    "bg-background ring-foreground/10 group-hover/page:ring-foreground/40 rounded-[2px] ring-1 transition-shadow",
                    {
                      "ring-foreground group-hover/page:ring-foreground ring-2":
                        index === cursorIndex,
                    },
                  )}
                  style={{ height: tileHeight }}
                />
                <div
                  className={cn("text-muted-foreground flex h-6 items-end gap-2 text-xs", {
                    "text-foreground font-medium": isCurrent,
                  })}
                >
                  <span className="text-foreground min-w-0 flex-1 truncate">{chapter}</span>
                  <span className="tabular-nums">{page.label}</span>
                </div>
              </div>
            );
          })}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0">
            {children(visibleWindow)}
          </div>
        </div>
      </div>
    </section>
  );
}
