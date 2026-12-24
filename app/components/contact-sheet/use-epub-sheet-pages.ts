import { useEffect, useMemo, useRef, useState } from "react";
import type { PageSheet, PageSheetMeasurement } from "@readmaxxing/epub-successor";
import type {
  ContactSheetChapter,
  ContactSheetPage,
} from "~/components/contact-sheet/contact-sheet-types";
import type { TocEntry } from "~/lib/context/reader-context";
import type { PublisherPageMap } from "~/lib/epub/publisher-pages";
import {
  pageIndexFromPositions,
  spineIndexFromCfi,
  type SuccessorRenditionAdapter,
} from "~/lib/epub/successor-reader-adapter";
import { flattenToc, getSpineIndexForHref, type ReaderBookLike } from "~/lib/epub/successor-toc";
import { isFurtherAlong } from "~/lib/position-compare";

const MEASURE_CONCURRENCY = 3;
const PUBLISH_INTERVAL_MS = 150;

interface TocTarget {
  readonly label: string;
  readonly spineIndex: number;
  readonly fragment: string | null;
}

export interface EpubSheetSection {
  readonly spineIndex: number;
  readonly firstPage: number;
  readonly pageCount: number;
  readonly measurement: PageSheetMeasurement | undefined;
}

function measurementOrder(sectionCount: number, start: number): number[] {
  return Array.from({ length: sectionCount }, (_, index) => index).sort(
    (left, right) => Math.abs(left - start) - Math.abs(right - start) || right - left,
  );
}

function publisherLabel(
  map: PublisherPageMap,
  spineIndex: number,
  page: number,
  measurement: PageSheetMeasurement | undefined,
): string {
  let best = 0;
  for (const [index, entry] of map.entries.entries()) {
    if (entry.spineIndex > spineIndex) break;
    const entryPage = entry.fragment ? (measurement?.fragmentPages.get(entry.fragment) ?? 0) : 0;
    if (entry.spineIndex < spineIndex || entryPage <= page) best = index;
  }
  return String(map.entries[best]?.pageNumber ?? best + 1);
}

export function useEpubSheetPages({
  sheet,
  rendition,
  book,
  toc,
  currentCfi,
}: {
  sheet: PageSheet;
  rendition: SuccessorRenditionAdapter;
  book: ReaderBookLike;
  toc: TocEntry[];
  currentCfi: string | null;
}) {
  const measureHostRef = useRef<HTMLDivElement>(null);
  const [revision, setRevision] = useState(0);
  const currentSpine = (currentCfi ? spineIndexFromCfi(currentCfi) : null) ?? 0;
  const [startSpine] = useState(currentSpine);

  const tocTargets = useMemo(
    () =>
      flattenToc(toc).flatMap((entry): TocTarget[] => {
        const spineIndex = getSpineIndexForHref(book, entry.href);
        if (spineIndex === null || !entry.label) return [];
        const hash = entry.href.indexOf("#");
        return [
          {
            label: entry.label,
            spineIndex,
            fragment: hash < 0 ? null : entry.href.slice(hash + 1) || null,
          },
        ];
      }),
    [book, toc],
  );

  useEffect(() => {
    const host = measureHostRef.current;
    if (!host) return;
    const controller = new AbortController();
    const { signal } = controller;
    const queue = measurementOrder(sheet.sectionCount, startSpine).filter(
      (index) => !sheet.measurement(index),
    );
    let publishTimer: ReturnType<typeof setTimeout> | null = null;
    const publish = (immediate: boolean) => {
      if (signal.aborted) return;
      if (immediate) {
        setRevision((value) => value + 1);
        return;
      }
      publishTimer ??= setTimeout(() => {
        publishTimer = null;
        setRevision((value) => value + 1);
      }, PUBLISH_INTERVAL_MS);
    };
    const work = async () => {
      while (!signal.aborted) {
        const spineIndex = queue.shift();
        if (spineIndex === undefined) return;
        const fragments = new Set<string>();
        for (const target of tocTargets) {
          if (target.spineIndex === spineIndex && target.fragment) fragments.add(target.fragment);
        }
        for (const entry of rendition.publisherPages?.entries ?? []) {
          if (entry.spineIndex === spineIndex && entry.fragment) fragments.add(entry.fragment);
        }
        try {
          await sheet.measure(spineIndex, { host, fragments: [...fragments], signal });
          publish(spineIndex === startSpine);
        } catch (error) {
          if (signal.aborted) return;
          console.error("Failed to measure contact sheet section", { spineIndex, error });
        }
      }
    };
    for (let index = 0; index < MEASURE_CONCURRENCY; index += 1) void work();
    return () => {
      controller.abort();
      if (publishTimer) clearTimeout(publishTimer);
    };
  }, [rendition, sheet, startSpine, tocTargets]);

  const sections = useMemo(() => {
    const result: EpubSheetSection[] = [];
    let firstPage = 0;
    for (let spineIndex = 0; spineIndex < sheet.sectionCount; spineIndex += 1) {
      const measurement = sheet.measurement(spineIndex);
      const pageCount = measurement?.pageCount ?? 1;
      result.push({ spineIndex, firstPage, pageCount, measurement });
      firstPage += pageCount;
    }
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet, revision]);

  const pages = useMemo(
    () =>
      sections.flatMap((section): ContactSheetPage[] => {
        const href = rendition.publication.readingOrder[section.spineIndex]!.href;
        return Array.from({ length: section.pageCount }, (_, page) => {
          const label = rendition.publisherPages
            ? publisherLabel(
                rendition.publisherPages,
                section.spineIndex,
                page,
                section.measurement,
              )
            : pageIndexFromPositions(rendition.positions, {
                href,
                spineIndex: section.spineIndex,
                localProgression: section.pageCount > 1 ? page / (section.pageCount - 1) : 0,
              });
          return { key: `${section.spineIndex}:${page}`, label: String(label ?? "") };
        });
      }),
    [rendition, sections],
  );

  const chapters = useMemo(
    () =>
      tocTargets.map((target): ContactSheetChapter => {
        const section = sections[target.spineIndex]!;
        const page = target.fragment
          ? (section.measurement?.fragmentPages.get(target.fragment) ?? 0)
          : 0;
        return { label: target.label, pageIndex: section.firstPage + page };
      }),
    [sections, tocTargets],
  );

  const currentIndex = useMemo(() => {
    const section = sections[currentSpine];
    if (!section) return 0;
    const starts = section.measurement?.pageStarts ?? [];
    let page = 0;
    for (let index = 1; currentCfi && index < starts.length; index += 1) {
      if (isFurtherAlong(starts[index]!, currentCfi)) break;
      page = index;
    }
    return section.firstPage + page;
  }, [currentCfi, currentSpine, sections]);

  return { measureHostRef, sections, pages, chapters, currentIndex };
}
