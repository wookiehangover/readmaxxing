import { useEffect, useRef } from "react";

const RENDER_DELAY_MS = 60;
const MAX_CACHED_PAGES = 120;

export type PdfThumbnailCache = Map<number, HTMLCanvasElement>;

interface PdfPageThumbnailProps {
  doc: any;
  cache: PdfThumbnailCache;
  pageNumber: number;
  width: number;
  height: number;
  top: number;
  left: number;
  pageColors?: { background: string; foreground: string };
}

function attach(host: HTMLElement, canvas: HTMLCanvasElement) {
  canvas.className = "size-full object-contain";
  host.replaceChildren(canvas);
}

function remember(cache: PdfThumbnailCache, pageNumber: number, canvas: HTMLCanvasElement) {
  cache.delete(pageNumber);
  cache.set(pageNumber, canvas);
  for (const key of cache.keys()) {
    if (cache.size <= MAX_CACHED_PAGES) break;
    cache.delete(key);
  }
}

export function PdfPageThumbnail({
  doc,
  cache,
  pageNumber,
  width,
  height,
  top,
  left,
  pageColors,
}: PdfPageThumbnailProps) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const ratio = window.devicePixelRatio || 1;
    const cached = cache.get(pageNumber);
    if (cached) {
      attach(host, cached);
      remember(cache, pageNumber, cached);
      if (cached.width >= width * ratio - 1 || cached.height >= height * ratio - 1) return;
    }
    let cancelled = false;
    let task: { promise: Promise<void>; cancel(): void } | null = null;
    const render = async () => {
      const page = await doc.getPage(pageNumber);
      if (cancelled) return;
      const natural = page.getViewport({ scale: 1 });
      const scale = Math.min(width / natural.width, height / natural.height) * ratio;
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      task = page.render({ canvas, viewport, ...(pageColors ? { pageColors } : {}) });
      await task!.promise;
      if (cancelled) return;
      remember(cache, pageNumber, canvas);
      attach(host, canvas);
    };
    const timeout = setTimeout(() => {
      render().catch((error: unknown) => {
        if (!cancelled) console.error("Failed to render PDF thumbnail", { pageNumber, error });
      });
    }, RENDER_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
      task?.cancel();
    };
  }, [cache, doc, height, pageColors, pageNumber, width]);

  return (
    <div
      ref={hostRef}
      className="absolute overflow-hidden rounded-[2px]"
      style={{ top, left, width, height, backgroundColor: pageColors?.background ?? "#fff" }}
    />
  );
}
