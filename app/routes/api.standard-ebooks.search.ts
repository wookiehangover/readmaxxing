import { getCatalog, searchCatalog } from "~/lib/standard-ebooks-catalog.server";
import { fetchEbookResource } from "~/lib/standard-ebooks-fetch.server";
import { parseHTML } from "linkedom";
import type { Route } from "./+types/api.standard-ebooks.search";
import type { SEBook, SESearchResult } from "~/lib/standard-ebooks";

export const SE_BASE = "https://standardebooks.org";

export function parseSearchHtml(html: string, page: number): SESearchResult {
  const { document: doc } = parseHTML(html);
  const items = doc.querySelectorAll('li[typeof="schema:Book"]');
  const books: SEBook[] = [];

  items.forEach((li) => {
    if (li.querySelector(".placeholder-cover")) {
      return;
    }

    const titleEl = li.querySelector('[property="schema:name"]');
    const authorEl = li.querySelector('[typeof="schema:Person"] [property="schema:name"]');
    const imgEl = li.querySelector("img");
    const aboutAttr = li.getAttribute("about");

    if (titleEl && authorEl && aboutAttr) {
      const src = imgEl?.getAttribute("src")?.trim();
      const cover = src && URL.canParse(src, SE_BASE) ? new URL(src, SE_BASE) : null;
      books.push({
        title: titleEl.textContent?.trim() ?? "",
        author: authorEl.textContent?.trim() ?? "",
        urlPath: aboutAttr,
        coverUrl: cover?.protocol === "https:" ? cover.href : null,
      });
    }
  });

  let totalPages = 1;
  const paginationLinks = doc.querySelectorAll("nav.pagination a");
  paginationLinks.forEach((a) => {
    const pageNum = Number(a.textContent?.trim());
    if (Number.isSafeInteger(pageNum) && pageNum > totalPages) {
      totalPages = pageNum;
    }
  });

  return { books, currentPage: page, totalPages };
}

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const query = url.searchParams.get("query") ?? "";
  const requestedPage = Number(url.searchParams.get("page"));
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const data = await searchBooks(query, page, request.signal);
  return Response.json(data, {
    headers: {
      "Cache-Control": "public, max-age=300, stale-while-revalidate=600",
    },
  });
}

export async function searchBooks(query: string, page: number, signal: AbortSignal) {
  const catalog = await getCatalog(signal);
  if (catalog) return searchCatalog(catalog, query, page);
  const params = query
    ? new URLSearchParams({
        query,
        "per-page": "12",
        page: String(page),
      })
    : new URLSearchParams({
        "per-page": "12",
        page: String(page),
        sort: "popularity",
      });

  const res = await fetchEbookResource(`${SE_BASE}/ebooks?${params.toString()}`, signal);

  const html = await res.text();
  return parseSearchHtml(html, page);
}
