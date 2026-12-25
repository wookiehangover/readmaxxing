import {
  CONTENT_IFRAME_SANDBOX,
  type ContentTransform,
} from "../content-pipeline/content-pipeline";
import { generateCfi } from "../locations/cfi";
import type { Publication } from "../publication-model/publication-model";
import { normalizePublicationPath } from "../publication-model/paths";
import type { ResourceProvider } from "../resource-loader/resource-loader";
import { ResourceUrlManager } from "../resource-loader/urls";
import { fragmentElement } from "./content-range";
import type { NavigatorPreferences } from "./preferences";
import { prepareSection, type PreparedSection } from "./prepare-section";

const XHTML_NAMESPACE = "http://www.w3.org/1999/xhtml";
const SHEET_STYLE_ID = "epub-successor-page-sheet-style";
const FONT_TIMEOUT_MS = 3_000;
const MEDIA_ELEMENTS = new Set(["img", "svg", "video", "canvas", "math"]);

export interface PageSheetGeometry {
  readonly width: number;
  readonly height: number;
  readonly inlineMargin: number;
  readonly blockMargin: number;
}

export interface PageSheetOptions {
  readonly resourceProvider: ResourceProvider;
  readonly preferences: NavigatorPreferences;
  readonly geometry: PageSheetGeometry;
  readonly transforms?: readonly ContentTransform[];
}

export interface PageSheetMeasurement {
  readonly pageCount: number;
  readonly pageStarts: readonly string[];
  readonly fragmentPages: ReadonlyMap<string, number>;
}

export interface PageSheetWindow {
  readonly startPage: number;
  readonly pageCount: number;
  readonly gap: number;
}

export interface PageSheetView {
  show(window: PageSheetWindow): void;
  destroy(): void;
}

interface SectionEntry {
  readonly prepared: Promise<PreparedSection>;
  references: number;
}

interface LoadedFrame {
  readonly document: Document;
  readonly element: HTMLIFrameElement;
  release(): void;
}

function abortError(): DOMException {
  return new DOMException("Page sheet work was aborted", "AbortError");
}

function loadFrame(
  frame: HTMLIFrameElement,
  host: HTMLElement,
  url: string,
  signal: AbortSignal,
): Promise<Document> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      frame.removeEventListener("load", loaded);
      signal.removeEventListener("abort", aborted);
    };
    const loaded = () => {
      cleanup();
      if (frame.contentDocument?.body) resolve(frame.contentDocument);
      else reject(new Error("Publication section document is inaccessible"));
    };
    const aborted = () => {
      cleanup();
      reject(abortError());
    };
    if (signal.aborted) {
      reject(abortError());
      return;
    }
    frame.addEventListener("load", loaded);
    signal.addEventListener("abort", aborted, { once: true });
    frame.src = url;
    host.append(frame);
  });
}

async function fontsSettled(document: Document): Promise<void> {
  if (!document.fonts) return;
  document.body.getBoundingClientRect();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    document.fonts.ready,
    new Promise<void>((resolve) => {
      timeout = setTimeout(resolve, FONT_TIMEOUT_MS);
    }),
  ]);
  clearTimeout(timeout);
}

export class PageSheet {
  readonly direction: "ltr" | "rtl";
  readonly geometry: PageSheetGeometry;
  readonly #publication: Publication;
  readonly #options: PageSheetOptions;
  readonly #urlManager: ResourceUrlManager;
  readonly #controller = new AbortController();
  readonly #sections = new Map<number, SectionEntry>();
  readonly #measurements = new Map<number, PageSheetMeasurement>();

  constructor(publication: Publication, options: PageSheetOptions) {
    this.#publication = publication;
    this.#options = options;
    this.#urlManager = new ResourceUrlManager(options.resourceProvider);
    this.geometry = options.geometry;
    const { pageProgressionDirection, direction } = publication.metadata;
    this.direction =
      pageProgressionDirection === "rtl" ||
      (pageProgressionDirection !== "ltr" && direction === "rtl")
        ? "rtl"
        : "ltr";
  }

  get sectionCount(): number {
    return this.#publication.readingOrder.length;
  }

  measurement(spineIndex: number): PageSheetMeasurement | undefined {
    return this.#measurements.get(spineIndex);
  }

  async measure(
    spineIndex: number,
    options: {
      readonly host: HTMLElement;
      readonly fragments?: readonly string[];
      readonly signal: AbortSignal;
    },
  ): Promise<PageSheetMeasurement> {
    const cached = this.#measurements.get(spineIndex);
    if (cached) return cached;
    const frame = await this.#openFrame(spineIndex, options.host, options.signal);
    try {
      const measurement = this.#measureDocument(
        frame.document,
        spineIndex,
        options.fragments ?? [],
      );
      this.#measurements.set(spineIndex, measurement);
      return measurement;
    } finally {
      frame.release();
    }
  }

  async mount(
    spineIndex: number,
    options: {
      readonly host: HTMLElement;
      readonly window: PageSheetWindow;
      readonly signal: AbortSignal;
    },
  ): Promise<PageSheetView> {
    const frame = await this.#openFrame(spineIndex, options.host, options.signal);
    const show = (window: PageSheetWindow) => this.#layout(frame, window);
    show(options.window);
    frame.element.style.visibility = "visible";
    return { show, destroy: () => frame.release() };
  }

  destroy(): void {
    if (this.#controller.signal.aborted) return;
    this.#controller.abort();
    this.#sections.clear();
    this.#urlManager.dispose();
  }

  async #openFrame(
    spineIndex: number,
    host: HTMLElement,
    signal: AbortSignal,
  ): Promise<LoadedFrame> {
    const section = this.#acquireSection(spineIndex);
    const element = host.ownerDocument.createElement("iframe");
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      element.remove();
      this.#releaseSection(spineIndex, section);
    };
    try {
      const prepared = await section.prepared;
      element.setAttribute("sandbox", CONTENT_IFRAME_SANDBOX);
      element.setAttribute("aria-hidden", "true");
      element.tabIndex = -1;
      element.style.cssText =
        `border:0;display:block;color-scheme:light;pointer-events:none;visibility:hidden;` +
        `max-width:none;width:${this.geometry.width}px;height:${this.geometry.height}px`;
      const document = await loadFrame(element, host, prepared.documentLease.url, signal);
      const frame = { document, element, release };
      this.#layout(frame, { startPage: 0, pageCount: 1, gap: 0 });
      await fontsSettled(document);
      if (signal.aborted || this.#controller.signal.aborted) throw abortError();
      return frame;
    } catch (cause) {
      release();
      throw cause;
    }
  }

  #acquireSection(spineIndex: number): SectionEntry {
    if (this.#controller.signal.aborted) throw abortError();
    const existing = this.#sections.get(spineIndex);
    if (existing) {
      existing.references += 1;
      return existing;
    }
    const link = this.#publication.readingOrder[spineIndex];
    if (!link) throw new RangeError(`No spine item exists at index ${spineIndex}`);
    const entry: SectionEntry = {
      references: 1,
      prepared: prepareSection({
        urlManager: this.#urlManager,
        href: normalizePublicationPath(link.href.split("#")[0]!),
        spineIndex,
        documentKey: `sheet-${spineIndex}`,
        preferences: this.#options.preferences,
        transforms: this.#options.transforms,
        signal: this.#controller.signal,
      }),
    };
    this.#sections.set(spineIndex, entry);
    return entry;
  }

  #releaseSection(spineIndex: number, entry: SectionEntry): void {
    entry.references -= 1;
    if (entry.references > 0) return;
    if (this.#sections.get(spineIndex) === entry) this.#sections.delete(spineIndex);
    void entry.prepared.then(
      (prepared) => {
        prepared.documentLease.dispose();
        prepared.scope.dispose();
      },
      () => {},
    );
  }

  #layout(frame: Pick<LoadedFrame, "document" | "element">, window: PageSheetWindow): void {
    const { width, height, inlineMargin, blockMargin } = this.geometry;
    const columnWidth = Math.max(1, width - inlineMargin * 2);
    const contentHeight = Math.max(1, height - blockMargin * 2);
    const stride = width + window.gap;
    const offset = window.startPage * stride * (this.direction === "rtl" ? 1 : -1);
    frame.element.style.width = `${window.pageCount * stride - window.gap}px`;

    let style = frame.document.getElementById(SHEET_STYLE_ID);
    if (!style) {
      style = frame.document.createElementNS(XHTML_NAMESPACE, "style");
      style.id = SHEET_STYLE_ID;
      (frame.document.head ?? frame.document.documentElement).append(style);
    }
    style.textContent =
      `html{width:${width}px !important;height:${height}px !important;overflow:hidden !important;` +
      `direction:${this.direction} !important;}` +
      `html,body{background:transparent !important;}` +
      `body{box-sizing:border-box !important;width:${width}px !important;height:${height}px !important;` +
      `min-height:0 !important;max-width:none !important;margin:0 !important;` +
      `padding:${blockMargin}px ${inlineMargin}px !important;overflow:visible !important;` +
      `column-fill:auto !important;column-width:${columnWidth}px !important;` +
      `column-gap:${inlineMargin * 2 + window.gap}px !important;` +
      `transform:translateX(${offset}px) !important;}` +
      `img{box-sizing:border-box !important;max-width:min(100%,${columnWidth}px) !important;` +
      `max-height:${contentHeight}px !important;object-fit:contain !important;}`;
  }

  #measureDocument(
    document: Document,
    spineIndex: number,
    fragments: readonly string[],
  ): PageSheetMeasurement {
    const { width } = this.geometry;
    const scrolling = document.scrollingElement ?? document.documentElement;
    const pageLimit = Math.max(1, Math.ceil(scrolling.scrollWidth / width));
    const range = document.createRange();
    const pageOf = (rect: DOMRect): number => {
      const center = rect.left + rect.width / 2;
      return Math.floor((this.direction === "rtl" ? width - center : center) / width);
    };
    const lastPageOf = (rects: DOMRectList): number => {
      let last = -1;
      for (const rect of Array.from(rects)) {
        if (rect.width <= 0 || rect.height <= 0) continue;
        const page = pageOf(rect);
        if (page < pageLimit) last = Math.max(last, page);
      }
      return last;
    };
    const cfiAt = (node: Node, offset: number): string => {
      range.setStart(node, offset);
      range.collapse(true);
      return generateCfi(range, { spineIndex });
    };
    const offsetReaching = (node: Text, page: number): number => {
      let low = 0;
      let high = node.length;
      while (low < high) {
        const middle = Math.floor((low + high) / 2);
        range.setStart(node, 0);
        range.setEnd(node, middle + 1);
        if (lastPageOf(range.getClientRects()) >= page) high = middle;
        else low = middle + 1;
      }
      return Math.min(low, Math.max(0, node.length - 1));
    };

    const pageStarts: string[] = [];
    const walker = document.createTreeWalker(document.body, 1 | 4);
    let node = walker.nextNode();
    while (node) {
      if (node.nodeType === 3) {
        const text = node as Text;
        if (text.data.trim()) {
          range.selectNodeContents(text);
          const last = lastPageOf(range.getClientRects());
          while (pageStarts.length <= last) {
            pageStarts.push(cfiAt(text, offsetReaching(text, pageStarts.length)));
          }
        }
      } else if (MEDIA_ELEMENTS.has((node as Element).localName.toLowerCase())) {
        const last = lastPageOf((node as Element).getClientRects());
        if (pageStarts.length <= last) {
          const parent = node.parentNode!;
          const cfi = cfiAt(parent, Array.prototype.indexOf.call(parent.childNodes, node));
          while (pageStarts.length <= last) pageStarts.push(cfi);
        }
      }
      node = walker.nextNode();
    }
    if (pageStarts.length === 0) pageStarts.push(`epubcfi(/6/${(spineIndex + 1) * 2}!/4)`);

    const fragmentPages = new Map<string, number>();
    for (const fragment of fragments) {
      const element = fragmentElement(document, fragment);
      const rect = element?.getClientRects()[0];
      if (!rect) continue;
      const start = this.direction === "rtl" ? width - rect.right : rect.left;
      const page = Math.floor((start + 1) / width);
      fragmentPages.set(fragment, Math.min(pageStarts.length - 1, Math.max(0, page)));
    }
    return { pageCount: pageStarts.length, pageStarts, fragmentPages };
  }
}
