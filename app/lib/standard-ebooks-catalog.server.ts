import { decodeBook } from "./standard-ebooks";
import { fetchEbookResource } from "./standard-ebooks-fetch.server";

type Edition = { book: ReturnType<typeof decodeBook>; epubUrl: string };
let cache: { url: string; expires: number; entries: Edition[] } | undefined;

export async function getCatalog(signal: AbortSignal) {
  const url = process.env.STANDARD_EBOOKS_CATALOG_URL;
  if (!url) return null;
  if (cache?.url === url && cache.expires > Date.now()) return cache.entries;
  const response = await fetchEbookResource(url, signal);
  const data: unknown = await response.json();
  if (!Array.isArray(data)) throw new Response("Invalid ebook catalog", { status: 502 });
  const root = new URL(".", url).href;
  const entries = data.map((item) => {
    const { title, author, urlPath, coverUrl, summary, subjects } = decodeBook(item);
    const epubUrl: unknown = item.epubUrl;
    if (typeof epubUrl !== "string" || !new URL(epubUrl).href.startsWith(root)) {
      throw new Response("Invalid ebook location", { status: 502 });
    }
    return { book: { title, author, urlPath, coverUrl, summary, subjects }, epubUrl };
  });
  cache = { url, expires: Date.now() + 300_000, entries };
  return entries;
}

function normalize(value: string) {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function searchCatalog(entries: Edition[], query: string, page: number) {
  const terms = normalize(query).split(" ");
  const matches = entries
    .map((entry) => entry.book)
    .filter((book) => {
      const text = normalize(
        [book.title, book.author, ...(book.subjects ?? []), book.summary].join(" "),
      );
      return terms.every((term) => text.includes(term));
    });
  return {
    books: matches.slice((page - 1) * 12, page * 12),
    currentPage: page,
    totalPages: Math.max(1, Math.ceil(matches.length / 12)),
  };
}
