import { useCallback, useEffect, useRef, useState } from "react";
import {
  createNavigator,
  openPublication,
  openZipResourceProvider,
  type Navigator,
  type NavigatorPreferences,
  type PersistentLocator,
  type Relocation,
  type ZipResourceProvider,
} from "@readmaxxing/epub-successor";
import { toast } from "sonner";
import { usePageTurnExperiment } from "~/components/page-turn-experiment";
import { showHandPageTurn } from "~/lib/epub/hand-page-turn";
import { usePositionNudge } from "~/hooks/use-position-nudge";
import { registerEpubContentInteractions } from "~/hooks/epub-content-interactions";
import { useOptionalWorkspace } from "~/lib/context/workspace-context";
import type { TocEntry } from "~/lib/context/reader-context";
import { isEditableElement } from "~/lib/dom-utils";
import { buildEpubReadingUnit } from "~/lib/epub/epub-reading-unit";
import { getTypographyCss } from "~/lib/epub/epub-rendering-utils";
import { getThemeColorCss } from "~/lib/epub/epub-theme-utils";
import {
  buildPublisherPageMap,
  resolvePublisherPage,
  type PublisherPageMap,
} from "~/lib/epub/publisher-pages";
import {
  createSuccessorBookAdapter,
  extractCompatibleToc,
  generateSuccessorPositions,
  pageIndexFromPositions,
  parseSuccessorPositionCache,
  serializeSuccessorPositionCache,
  spineIndexFromCfi,
  SuccessorRenditionAdapter,
} from "~/lib/epub/successor-reader-adapter";
import {
  logicalChapterIndex,
  normalizeEpubHref,
  resolveCurrentChapterLabel,
  resolveTocNavigationTarget,
  type ReaderBookLike,
  type TocNavigationTarget,
} from "~/lib/epub/successor-toc";
import {
  getReadingPositionRestoreTarget,
  resolveStartPosition,
  type StoredReadingPosition,
} from "~/lib/position-utils";
import type { ReadingDwellUnit } from "~/hooks/use-reader-dwell";
import { resolveTheme } from "~/lib/settings";
import type { FontWeight, ReaderLayout, TextAlign, Theme } from "~/lib/settings";
import { registerActiveReader, unregisterActiveReader } from "~/lib/sync/active-readers";
import { loadBookDataRequested } from "~/lib/themis/books/books-slice";
import { useAppStore } from "~/lib/themis/provider";
import {
  closeReviewBook,
  openReviewBook,
  reviewLocalSourcesObserved,
} from "~/lib/themis/reviews/reviews-slice";
import { loadReviewNavigationSource } from "~/lib/epub/review-navigation-source";
import { ReviewNavigation, type ReviewNavigationControls } from "~/lib/epub/review-navigation";
import {
  flushReadingPositionRequested,
  hydrateLocationCacheRequested,
  hydrateReadingPositionsRequested,
  readingPositionChanged,
  recordReadingHistoryRequested,
  saveLocationCacheRequested,
} from "~/lib/themis/reading-positions/reading-positions-slice";

export { resolveTocNavigationTarget } from "~/lib/epub/successor-toc";
export type { TocNavigationTarget } from "~/lib/epub/successor-toc";

const LAYOUT_POSITION_GUARD_MS = 4000;
const MOBILE_PAGINATED_INLINE_MARGIN = 40;
const DESKTOP_PAGINATED_INLINE_MARGIN = 64;
const READER_COLUMN_MAX_CH = 72;

/** Width of the host's `72ch` reading column, measured in the reader pane's font. */
function measureReaderColumnWidth(container: HTMLElement): number | undefined {
  const host = container.parentElement;
  if (!host) return undefined;
  const probe = host.ownerDocument.createElement("div");
  probe.style.cssText = `position:absolute;visibility:hidden;pointer-events:none;width:${READER_COLUMN_MAX_CH}ch`;
  host.append(probe);
  const width = probe.getBoundingClientRect().width;
  probe.remove();
  return width > 0 ? width : undefined;
}

function paginatedInlineChrome(
  config: UseEpubLifecycleConfig,
  container: HTMLElement | null,
): Pick<NavigatorPreferences, "pageInlineMargin" | "pageMaxInlineSize"> {
  const layout = config.readerLayout;
  if (layout === "scroll") return { pageInlineMargin: 0 };
  if (config.isMobile) return { pageInlineMargin: MOBILE_PAGINATED_INLINE_MARGIN };
  if (layout !== "single") return { pageInlineMargin: 0 };
  // Desktop single pages fill the pane so turns slide edge to edge; the
  // margin keeps the resting text column at the host's 72ch width.
  const columnWidth = container ? measureReaderColumnWidth(container) : undefined;
  return {
    pageInlineMargin: DESKTOP_PAGINATED_INLINE_MARGIN,
    ...(columnWidth
      ? { pageMaxInlineSize: Math.max(1, columnWidth - DESKTOP_PAGINATED_INLINE_MARGIN * 2) }
      : {}),
  };
}

function hasLayoutSize(element: HTMLElement): boolean {
  const rect = element.getBoundingClientRect();
  return (rect.width || element.clientWidth) > 0 && (rect.height || element.clientHeight) > 0;
}

interface CfiDisplayTarget {
  display(
    target?: string | number,
    options?: { readonly localProgression?: number },
  ): Promise<unknown>;
}

export async function displayStoredCfiWithFallback(
  rendition: CfiDisplayTarget,
  cfi: string,
  onFallback: (error: unknown) => void,
  options?: { readonly localProgression?: number },
): Promise<void> {
  try {
    await rendition.display(cfi, options);
  } catch (error) {
    onFallback(error);
    await rendition.display(spineIndexFromCfi(cfi) ?? 0);
  }
}

export async function displayEpubTargetWithCfiFallback(
  rendition: CfiDisplayTarget,
  target: string,
  onFallback: (error: unknown) => void,
  options?: { readonly localProgression?: number },
): Promise<void> {
  if (!target.trim().startsWith("epubcfi(")) {
    await rendition.display(target, options);
    return;
  }
  await displayStoredCfiWithFallback(rendition, target, onFallback, options);
}

export interface ChatContextEntry {
  currentChapterIndex: number;
  currentSpineHref: string;
  visibleText: string;
}

export interface UseEpubLifecycleConfig {
  /** Only the active, private EPUB owns a review context. Public/PDF readers omit this. */
  reviewContext?: boolean;
  bookId: string;
  containerRef: React.RefObject<HTMLDivElement | null>;
  loadData?: () => Promise<ArrayBuffer>;
  initialPosition?: string | null;
  persistPosition?: boolean;
  readerLayout: ReaderLayout;
  fontFamily: string;
  fontSize: number;
  fontWeight: FontWeight;
  lineHeight: number;
  textAlign: TextAlign;
  theme: Theme;
  loadAndApplyHighlights: (rendition: SuccessorRenditionAdapter) => Promise<void>;
  registerSelectionHandler: (rendition: SuccessorRenditionAdapter) => void;
  enabled?: boolean;
  panelId?: string;
  chatContextMap?: React.MutableRefObject<Map<string, ChatContextEntry>>;
  onReadingUnitChange?: (unit: ReadingDwellUnit | null) => void;
  onRenditionReady?: (navigateToCfi: (cfi: string) => void) => void;
  onTocExtracted?: (toc: TocEntry[]) => void;
  onCleanupToc?: () => void;
  onSearchOpen?: () => void;
  onRelocated?: () => void;
  isMobile?: boolean;
  enablePageSwiping?: boolean;
  pageTurnAnimation?: "slide" | "hand";
  onToggleToolbar?: () => void;
  panelRef?: React.RefObject<HTMLDivElement | null>;
  bookRef?: React.MutableRefObject<any | null>;
  renditionRef?: React.MutableRefObject<any | null>;
}

export interface UseEpubLifecycleReturn {
  reviewNavigation: React.RefObject<ReviewNavigationControls | null>;
  bookRef: React.MutableRefObject<any | null>;
  renditionRef: React.MutableRefObject<any | null>;
  loadError: boolean;
  navigationInProgressRef: React.MutableRefObject<boolean>;
  markNavigationInProgress: () => void;
  markLayoutChangeInProgress: () => void;
  toc: TocEntry[];
  currentChapterLabel: string | null;
  bookProgress: number;
  currentPage: number | null;
  totalPages: number | null;
  navigateToCfi: (cfi: string) => void;
  navigateToTocHref: (href: string) => void;
  flushPositionSave: () => void;
  latestCfiRef: React.MutableRefObject<string | null>;
}

function readerPreferences(
  config: UseEpubLifecycleConfig,
  container: HTMLElement | null,
): NavigatorPreferences {
  const layout = config.readerLayout;
  const theme = resolveTheme(config.theme);
  return {
    flow: layout === "scroll" ? "scrolled" : "paginated",
    spread: layout === "spread" ? "double" : "single",
    ...paginatedInlineChrome(config, container),
    pageTurnAnimation: layout === "scroll" ? "none" : "slide",
    pageTurnDurationMs: config.pageTurnAnimation === "hand" ? 650 : 250,
    fontFamily: config.fontFamily,
    fontSize: config.fontSize,
    lineHeight: config.lineHeight,
    theme,
    // Page chrome is layout geometry, not the user's typography margin setting.
    // Single-page insets live inside the full-width iframe; spread and scroll
    // insets remain on the host surface.
    preferenceCss: `${getTypographyCss(
      config.fontFamily,
      config.fontSize,
      config.fontWeight,
      config.lineHeight,
      config.textAlign,
    )}\n${getThemeColorCss(theme)}`,
    readerBaseCss: `
      html, body { box-sizing: border-box; margin: 0; min-height: 100%; }
      body { overflow-wrap: anywhere; }
      section[class*="titlepage"] h1, section[class*="titlepage"] p,
      section[class*="colophon"] h2, section[class*="imprint"] h2 {
        position: static !important; left: auto !important;
      }
      .search-hl { background-color: rgba(59,130,246,.25) !important; }
      .search-hl-current { background-color: rgba(59,130,246,.6) !important; }
    `,
  };
}

function mapToc(
  entries: readonly { title: string; href: string; children: readonly any[] }[],
): TocEntry[] {
  return entries.map((entry) => ({
    label: entry.title.trim(),
    href: entry.href,
    ...(entry.children.length ? { subitems: mapToc(entry.children) } : {}),
  }));
}

export function useEpubLifecycle(inputConfig: UseEpubLifecycleConfig): UseEpubLifecycleReturn {
  const experiment = usePageTurnExperiment();
  const config = { ...inputConfig, pageTurnAnimation: experiment?.animation ?? "slide" };
  const {
    bookId,
    containerRef,
    enabled = true,
    loadData,
    initialPosition,
    persistPosition = true,
  } = config;
  const internalBookRef = useRef<any | null>(null);
  const internalRenditionRef = useRef<any | null>(null);
  const bookRef = config.bookRef ?? internalBookRef;
  const renditionRef = config.renditionRef ?? internalRenditionRef;
  const navigatorRef = useRef<Navigator | null>(null);
  const reviewNavigation = useRef<ReviewNavigation | null>(null);
  const reviewReaderId = useRef(crypto.randomUUID());
  const configRef = useRef(config);
  configRef.current = config;
  const latestCfiRef = useRef<string | null>(null);
  const latestLayoutRef = useRef<{ localProgression?: number; spineIndex?: number }>({});
  const navigationInProgressRef = useRef(false);
  const navigationTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressPositionSaveRef = useRef(false);
  const layoutPositionGuardUntilRef = useRef(0);
  const warnedBrokenTocBookIdsRef = useRef(new Set<string>());
  const [toc, setToc] = useState<TocEntry[]>([]);
  const [currentChapterLabel, setCurrentChapterLabel] = useState<string | null>(null);
  const [bookProgress, setBookProgress] = useState(0);
  const [totalPages, setTotalPages] = useState<number | null>(null);
  const [currentPage, setCurrentPage] = useState<number | null>(null);
  const [hasRestoredPosition, setHasRestoredPosition] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const ws = useOptionalWorkspace();
  const store = useAppStore();
  // Plain values are needed for the third-party navigator's lifecycle/dependencies.
  const reviewRequirement = store.reviewsSelectors.selectReviewRequirement.useValue(bookId);
  const reviewPreferences = store.reviewsSelectors.selectReviewPreferences.useValue(bookId);
  const reviewReady =
    !config.reviewContext || (reviewRequirement !== "loading" && reviewRequirement !== "storage");
  const reviewEnabled = !!config.reviewContext && reviewPreferences.enabled;

  useEffect(() => {
    if (!enabled || !config.reviewContext) return;
    const readerId = reviewReaderId.current;
    // Parent cleanup can dispose the Store before this child effect cleans up.
    // Retain this scope's Redux dispatch instead of reading the disposed getter.
    const dispatch = store.dispatch;
    dispatch(openReviewBook(bookId, readerId));
    return () => {
      dispatch(closeReviewBook(readerId));
    };
  }, [bookId, enabled, config.reviewContext, store]);

  const clearNavigationInProgress = useCallback(() => {
    navigationInProgressRef.current = false;
    if (navigationTimeoutRef.current) clearTimeout(navigationTimeoutRef.current);
    navigationTimeoutRef.current = null;
  }, []);

  const markNavigationInProgress = useCallback(() => {
    navigationInProgressRef.current = true;
    configRef.current.onReadingUnitChange?.(null);
    if (navigationTimeoutRef.current) clearTimeout(navigationTimeoutRef.current);
    navigationTimeoutRef.current = setTimeout(clearNavigationInProgress, 3000);
  }, [clearNavigationInProgress]);

  const markLayoutChangeInProgress = useCallback(() => {
    layoutPositionGuardUntilRef.current = Date.now() + LAYOUT_POSITION_GUARD_MS;
  }, []);

  const flushPositionSave = useCallback(() => {
    if (configRef.current.persistPosition === false) return;
    const cfi = latestCfiRef.current;
    if (!cfi) return;
    const panelId = configRef.current.panelId;
    const { localProgression, spineIndex } = latestLayoutRef.current;
    store.dispatch(
      flushReadingPositionRequested({
        bookId,
        cfi,
        ...(panelId !== undefined ? { panelId } : {}),
        ...(localProgression !== undefined ? { localProgression } : {}),
        ...(spineIndex !== undefined ? { spineIndex } : {}),
      }),
    );
  }, [bookId, store]);

  const displayCfiWithFallback = useCallback(
    async (
      rendition: SuccessorRenditionAdapter,
      cfi: string,
      options?: { readonly localProgression?: number },
    ) => {
      suppressPositionSaveRef.current = true;
      try {
        await displayEpubTargetWithCfiFallback(
          rendition,
          cfi,
          (error) => {
            console.warn("Stored EPUB CFI could not be resolved; falling back to spine start", {
              bookId,
              cfi,
              error,
            });
          },
          options,
        );
      } finally {
        suppressPositionSaveRef.current = false;
      }
    },
    [bookId],
  );

  const navigateToCfi = useCallback(
    (cfi: string) => {
      const rendition = renditionRef.current as SuccessorRenditionAdapter | null;
      if (!rendition) return;
      markNavigationInProgress();
      void displayCfiWithFallback(rendition, cfi)
        .then(() => {
          markNavigationInProgress();
          rendition.navigator.reportRelocation();
        })
        .catch((error) => {
          clearNavigationInProgress();
          console.warn("CFI navigation failed:", error);
        });
    },
    [clearNavigationInProgress, displayCfiWithFallback, markNavigationInProgress, renditionRef],
  );

  const navigateToTocHref = useCallback(
    (href: string) => {
      const book = bookRef.current as ReaderBookLike | null;
      const rendition = renditionRef.current as SuccessorRenditionAdapter | null;
      if (!book || !rendition) return;
      const tryDisplay = async (target: string | number) => {
        markNavigationInProgress();
        try {
          await rendition.display(target);
          return true;
        } catch {
          clearNavigationInProgress();
          return false;
        }
      };
      void (async () => {
        if (await tryDisplay(href)) return;
        const normalized = normalizeEpubHref(href);
        if (normalized !== href && (await tryDisplay(normalized))) return;
        const target: TocNavigationTarget = resolveTocNavigationTarget(book, toc, href);
        if (target.kind === "spineIndex" && (await tryDisplay(target.index))) return;
        if (target.kind === "fallback" && (await tryDisplay(target.href))) return;
        if (!warnedBrokenTocBookIdsRef.current.has(bookId)) {
          warnedBrokenTocBookIdsRef.current.add(bookId);
          console.warn("TOC navigation failed:", { bookId, href });
          toast("This book's table of contents may have broken links.");
        }
      })();
    },
    [bookId, bookRef, clearNavigationInProgress, markNavigationInProgress, renditionRef, toc],
  );

  usePositionNudge({
    bookId,
    enabled: enabled && hasRestoredPosition && persistPosition,
    navigateToPosition: navigateToCfi,
  });

  useEffect(() => {
    if (!enabled || !reviewReady || !containerRef.current) return;
    const container = containerRef.current;
    const controller = new AbortController();
    let cancelled = false;
    let provider: ZipResourceProvider | null = null;
    let rendition: SuccessorRenditionAdapter | null = null;
    let bookAdapter: ReaderBookLike | null = null;
    let latestReadingUnit: ReadingDwellUnit | null = null;
    let tocData: TocEntry[] = [];
    let positions: readonly PersistentLocator[] = [];
    let publisherPages: PublisherPageMap | null = null;
    let layoutRestoreInProgress = false;
    let mobileLayoutObserver: ResizeObserver | null = null;
    let removeContentInteractions: (() => void) | null = null;
    if (persistPosition) registerActiveReader(bookId);
    setHasRestoredPosition(false);
    setLoadError(false);

    if (configRef.current.panelId === undefined && typeof ResizeObserver !== "undefined") {
      let layoutWasVisible = hasLayoutSize(container);
      mobileLayoutObserver = new ResizeObserver(() => {
        const layoutIsVisible = hasLayoutSize(container);
        if (layoutIsVisible === layoutWasVisible) return;
        layoutWasVisible = layoutIsVisible;
        markLayoutChangeInProgress();
      });
      mobileLayoutObserver.observe(container);
    }

    const saveRelocation = (cfi: string, relocation: Relocation) => {
      // A chapter-clipped percentage is not a full-spine percentage. Its exact
      // return-page geometry belongs only in the review's opaque locator.
      const localProgression = rendition?.navigator.currentContentRange
        ? undefined
        : relocation.localProgression;
      latestLayoutRef.current = {
        localProgression,
        spineIndex: relocation.spineIndex,
      };
      latestCfiRef.current = cfi;
      if (!persistPosition) return;
      const panelId = configRef.current.panelId;
      store.dispatch(
        readingPositionChanged({
          bookId,
          cfi,
          ...(panelId !== undefined ? { panelId } : {}),
          localProgression,
          spineIndex: relocation.spineIndex,
        }),
      );
    };

    const restoreLastGoodPosition = async (
      position: StoredReadingPosition,
      candidateSpineIndex: number,
    ) => {
      if (!rendition || cancelled || layoutRestoreInProgress) return;
      layoutRestoreInProgress = true;
      try {
        const localProgression = position.localProgression;
        const navigator = navigatorRef.current;
        if (
          navigator &&
          position.spineIndex === candidateSpineIndex &&
          localProgression !== undefined &&
          Number.isFinite(localProgression)
        ) {
          suppressPositionSaveRef.current = true;
          try {
            navigator.restoreProgression(localProgression);
            return;
          } catch {
            // Fall through to a CFI display if resize settling has not completed.
          } finally {
            suppressPositionSaveRef.current = false;
          }
        }
        await displayCfiWithFallback(rendition, position.cfi, { localProgression });
      } catch (error) {
        console.warn("Failed to restore EPUB position after layout change", {
          bookId,
          cfi: position.cfi,
          error,
        });
      } finally {
        layoutRestoreInProgress = false;
      }
    };

    const handleRelocation = (relocation: Relocation) => {
      if (!rendition || !bookAdapter || cancelled) return;
      configRef.current.onRelocated?.();
      const navigationInProgress = navigationInProgressRef.current;
      clearNavigationInProgress();
      // Prefer the adapter location (set on the same relocation event). Fall back to a
      // spine-only CFI so page UI still updates if the adapter has not stamped location yet.
      const location = rendition.location?.start;
      const cfi = location?.cfi ?? `epubcfi(/6/${(relocation.spineIndex + 1) * 2}!/4)`;
      // Prefer publisher Real Page Numbers (nav/NCX page-list) when present; otherwise
      // fall back to character-sampled locations (epub.js-style heuristic).
      const publisher = publisherPages
        ? resolvePublisherPage(publisherPages, {
            href: relocation.href,
            spineIndex: relocation.spineIndex,
            localProgression: relocation.localProgression,
            document: rendition.contentDocument,
          })
        : null;
      const page =
        publisher?.currentPage ??
        pageIndexFromPositions(positions, {
          href: relocation.href,
          cfi,
          spineIndex: relocation.spineIndex,
          localProgression: relocation.localProgression,
        });
      const total = publisher?.totalPages ?? (positions.length || null);
      const chapterLabel = resolveCurrentChapterLabel(
        tocData,
        bookAdapter,
        relocation.href,
        relocation.spineIndex,
      );
      const progress =
        page !== null && total !== null && total > 0
          ? ((page - 1) / total) * 100
          : relocation.totalProgression * 100;
      setBookProgress(progress);
      setCurrentPage(page);
      setTotalPages(total);
      setCurrentChapterLabel(chapterLabel);
      if (configRef.current.chatContextMap && page !== null) {
        latestReadingUnit = buildEpubReadingUnit({
          href: relocation.href,
          page,
          chapterLabel,
          document: rendition.contentDocument,
          ...rendition.navigator.adjacentPageText,
        });
        configRef.current.chatContextMap.current.set(bookId, {
          currentChapterIndex: logicalChapterIndex(tocData, bookAdapter, relocation.spineIndex),
          currentSpineHref: relocation.href,
          visibleText: latestReadingUnit.text,
        });
        if (!suppressPositionSaveRef.current)
          configRef.current.onReadingUnitChange?.(latestReadingUnit);
      }
      // During restore, skip both the in-memory and IDB updates. Mounting the
      // spine emits a section-start CFI first; writing that would clobber the
      // real position and reopen at chapter start on the next refresh.
      if (suppressPositionSaveRef.current) return;
      const currentPosition = latestCfiRef.current
        ? {
            cfi: latestCfiRef.current,
            localProgression: latestLayoutRef.current.localProgression,
            spineIndex: latestLayoutRef.current.spineIndex,
          }
        : null;
      const layoutHasSize = hasLayoutSize(container);
      const restoreTarget = getReadingPositionRestoreTarget(
        currentPosition,
        {
          cfi,
          localProgression: relocation.localProgression,
          spineIndex: relocation.spineIndex,
        },
        {
          layoutHasSize,
          layoutChangeInProgress: Date.now() < layoutPositionGuardUntilRef.current,
          navigationInProgress,
        },
      );
      if (restoreTarget) {
        if (layoutHasSize) void restoreLastGoodPosition(restoreTarget, relocation.spineIndex);
        return;
      }
      saveRelocation(cfi, relocation);
      if (!persistPosition) return;
      store.dispatch(
        recordReadingHistoryRequested(bookId, {
          cfi,
          chapterHref: relocation.href,
          chapterLabel,
          percentage: progress,
          pageIndex: page,
          totalPages: total,
        }),
      );
    };

    const init = async () => {
      const data = loadData
        ? await loadData()
        : await new Promise<ArrayBuffer>((resolve, reject) => {
            store.dispatch(
              loadBookDataRequested(bookId, resolve, (error) => reject(new Error(error))),
            );
          });
      if (cancelled) return;
      provider = await openZipResourceProvider(data, { signal: controller.signal });
      const opened = await openPublication(provider, { signal: controller.signal });
      if (!opened.publication) throw new Error("EPUB publication could not be parsed");
      const publication = opened.publication;
      tocData = mapToc(await extractCompatibleToc(publication, provider));
      publisherPages = buildPublisherPageMap(opened.pageList, publication.readingOrder);
      const compatibilityBook = createSuccessorBookAdapter(publication, provider);
      bookAdapter = compatibilityBook as unknown as ReaderBookLike;
      bookRef.current = compatibilityBook;
      let review: ReviewNavigation | null = null;
      if (reviewEnabled) {
        const source = await loadReviewNavigationSource(data, publication, provider);
        if (cancelled) return;
        const readerId = reviewReaderId.current;
        store.dispatch(
          reviewLocalSourcesObserved(
            readerId,
            Object.fromEntries(source.units.map((unit) => [unit.boundary.key, unit.fingerprint])),
          ),
        );
        review = new ReviewNavigation(store, bookId, readerId, source, () => {
          const rect = container.getBoundingClientRect();
          return JSON.stringify([
            readerPreferences(configRef.current, container),
            rect.width,
            rect.height,
          ]);
        });
        reviewNavigation.current = review;
      }
      const navigator = createNavigator(publication, {
        container,
        preferences: readerPreferences(configRef.current, container),
        security: { resourceProvider: provider },
        navigationPolicy: review ?? undefined,
        pageTurnEffect: (direction) => {
          if (configRef.current.pageTurnAnimation === "hand")
            return showHandPageTurn(container, direction);
        },
      });
      navigatorRef.current = navigator;
      setToc(tocData);
      configRef.current.onTocExtracted?.(tocData);

      // Heuristic locations are only needed when there is no publisher page-list.
      if (!publisherPages) {
        if (persistPosition) {
          await new Promise<void>((resolve) => {
            store.dispatch(hydrateLocationCacheRequested(bookId, resolve));
          });
        }
        const cached = persistPosition
          ? (store.readingPositionsSelectors.selectLocationCache.select(store.state, bookId)
              ?.json ?? null)
          : null;
        const successorCache = parseSuccessorPositionCache(cached);
        positions =
          successorCache?.positions ?? (await generateSuccessorPositions(publication, provider));
        if (persistPosition && !successorCache) {
          store.dispatch(
            saveLocationCacheRequested(bookId, serializeSuccessorPositionCache(positions)),
          );
        }
      }

      rendition = new SuccessorRenditionAdapter(publication, navigator, positions, publisherPages);
      if (review) review.rendition = rendition;
      renditionRef.current = rendition;
      navigator.addEventListener("relocation", (event) =>
        handleRelocation((event as CustomEvent<Relocation>).detail),
      );

      const observedDocuments = new WeakSet<Document>();
      const turnPage = (direction: "prev" | "next") => {
        if (!rendition) return;
        markNavigationInProgress();
        void rendition[direction]().catch((error) => {
          clearNavigationInProgress();
          console.error("Failed to navigate publication", error);
        });
      };
      removeContentInteractions = registerEpubContentInteractions(rendition, {
        isPageSwipingEnabled: () =>
          Boolean(configRef.current.enablePageSwiping) &&
          configRef.current.readerLayout !== "scroll",
        onPrevious: () => turnPage("prev"),
        onNext: () => turnPage("next"),
        onToggleToolbar: () => configRef.current.onToggleToolbar?.(),
        onInteractiveNavigationStart: markNavigationInProgress,
        onInteractiveNavigationAbort: clearNavigationInProgress,
      });
      rendition.hooks.content.register(({ document }: { document: Document }) => {
        if (observedDocuments.has(document)) return;
        observedDocuments.add(document);
        document.addEventListener("keydown", (event) => {
          const target = event.target as Element | null;
          if (
            event.defaultPrevented ||
            target?.closest?.("input, textarea, select, [contenteditable], [data-review-editor]")
          )
            return;
          if ((event.metaKey || event.ctrlKey) && event.key === "f") {
            event.preventDefault();
            configRef.current.onSearchOpen?.();
          } else if (configRef.current.readerLayout !== "scroll" && event.key === "ArrowLeft") {
            markNavigationInProgress();
            void rendition?.prev().catch(clearNavigationInProgress);
          } else if (configRef.current.readerLayout !== "scroll" && event.key === "ArrowRight") {
            markNavigationInProgress();
            void rendition?.next().catch(clearNavigationInProgress);
          }
        });
      });

      let startPosition: StoredReadingPosition | null = initialPosition
        ? { cfi: initialPosition }
        : null;
      if (persistPosition) {
        const positionKeys =
          configRef.current.panelId === undefined ? [bookId] : [bookId, configRef.current.panelId];
        await new Promise<void>((resolve, reject) => {
          store.dispatch(
            hydrateReadingPositionsRequested(positionKeys, resolve, (error) =>
              reject(new Error(error)),
            ),
          );
        });
        startPosition = await resolveStartPosition({
          latest: latestCfiRef.current
            ? {
                cfi: latestCfiRef.current,
                localProgression: latestLayoutRef.current.localProgression,
                spineIndex: latestLayoutRef.current.spineIndex,
              }
            : null,
          panelId: configRef.current.panelId,
          bookId,
          getPositionRecord: async (key) => {
            const record = store.readingPositionsSelectors.selectPosition.select(store.state, key);
            if (!record?.cfi) return null;
            return {
              cfi: record.cfi,
              localProgression: record.localProgression,
              spineIndex: record.spineIndex,
            } satisfies StoredReadingPosition;
          },
        });
      }
      suppressPositionSaveRef.current = true;
      try {
        if (review) {
          const initialTarget = review.initialTarget(
            startPosition
              ? {
                  spineIndex: spineIndexFromCfi(startPosition.cfi) ?? 0,
                  cfi: startPosition.cfi,
                  localProgression: startPosition.localProgression,
                }
              : { spineIndex: 0 },
          );
          try {
            await navigator.display(initialTarget);
          } catch (error) {
            if (cancelled || (error instanceof DOMException && error.name === "AbortError"))
              throw error;
            await navigator.display(review.fallbackTarget(initialTarget));
          }
          latestCfiRef.current = rendition.location?.start.cfi ?? null;
          latestLayoutRef.current = {
            spineIndex: navigator.currentRelocation?.spineIndex,
            localProgression: navigator.currentContentRange
              ? undefined
              : navigator.currentRelocation?.localProgression,
          };
        } else if (startPosition) {
          await displayCfiWithFallback(rendition, startPosition.cfi, {
            localProgression: startPosition.localProgression,
          });
          // Keep the known-good stored position; do not replace it with
          // transient section-start CFIs emitted while mounting the spine.
          latestCfiRef.current = startPosition.cfi;
          latestLayoutRef.current = {
            localProgression: startPosition.localProgression,
            spineIndex: startPosition.spineIndex,
          };
        } else {
          await rendition.display();
        }
      } finally {
        suppressPositionSaveRef.current = false;
      }
      if (cancelled) return;
      setHasRestoredPosition(true);
      configRef.current.onReadingUnitChange?.(latestReadingUnit);
      await configRef.current.loadAndApplyHighlights(rendition);
      configRef.current.registerSelectionHandler(rendition);
      configRef.current.onRenditionReady?.(navigateToCfi);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as Element | null;
      if (
        event.defaultPrevented ||
        configRef.current.readerLayout === "scroll" ||
        isEditableElement() ||
        target?.closest?.("input, textarea, select, [contenteditable], [data-review-editor]")
      )
        return;
      if (ws?.activeClusterBookIdRef.current && ws.activeClusterBookIdRef.current !== bookId)
        return;
      if (!rendition || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
      markNavigationInProgress();
      void (event.key === "ArrowLeft" ? rendition.prev() : rendition.next()).catch((error) => {
        clearNavigationInProgress();
        console.error("Failed to navigate publication", error);
      });
    };
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("pagehide", flushPositionSave);
    void init().catch((error) => {
      if (persistPosition) unregisterActiveReader(bookId);
      if (!cancelled) {
        setLoadError(true);
        console.error("Failed to load book data:", error);
      }
    });

    return () => {
      cancelled = true;
      reviewNavigation.current?.destroy();
      reviewNavigation.current = null;
      controller.abort();
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("pagehide", flushPositionSave);
      flushPositionSave();
      clearNavigationInProgress();
      if (persistPosition) unregisterActiveReader(bookId);
      setToc([]);
      setHasRestoredPosition(false);
      setCurrentChapterLabel(null);
      configRef.current.onReadingUnitChange?.(null);
      configRef.current.onCleanupToc?.();
      mobileLayoutObserver?.disconnect();
      removeContentInteractions?.();
      rendition?.destroy();
      provider?.close();
      navigatorRef.current = null;
      bookRef.current = null;
      renditionRef.current = null;
    };
  }, [
    bookId,
    bookRef,
    clearNavigationInProgress,
    containerRef,
    displayCfiWithFallback,
    enabled,
    flushPositionSave,
    initialPosition,
    loadData,
    markNavigationInProgress,
    navigateToCfi,
    persistPosition,
    reviewReady,
    reviewEnabled,
    renditionRef,
    store,
    ws,
  ]);

  useEffect(() => {
    const navigator = navigatorRef.current;
    if (!navigator) return;
    markLayoutChangeInProgress();
    void navigator
      .setPreferences(readerPreferences(config, containerRef.current))
      .catch((error) => console.error("Failed to update reader preferences", error));
  }, [
    config.fontFamily,
    config.fontSize,
    config.fontWeight,
    config.isMobile,
    config.lineHeight,
    config.readerLayout,
    config.pageTurnAnimation,
    config.textAlign,
    config.theme,
    markLayoutChangeInProgress,
  ]);

  return {
    reviewNavigation,
    bookRef,
    renditionRef,
    loadError,
    navigationInProgressRef,
    markNavigationInProgress,
    markLayoutChangeInProgress,
    toc,
    currentChapterLabel,
    bookProgress,
    currentPage,
    totalPages,
    navigateToCfi,
    navigateToTocHref,
    flushPositionSave,
    latestCfiRef,
  };
}
