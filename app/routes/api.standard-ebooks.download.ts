import { getCatalog } from "~/lib/standard-ebooks-catalog.server";
import { fetchEbookResource } from "~/lib/standard-ebooks-fetch.server";
import type { Route } from "./+types/api.standard-ebooks.download";

const SE_BASE = "https://standardebooks.org";

export function isValidEbookPath(path: string): boolean {
  return !path.includes("//") && /^\/ebooks\/[a-zA-Z0-9/_-]+[a-zA-Z0-9]$/.test(path);
}

function deriveEpubDownloadUrl(urlPath: string): string {
  const segments = urlPath.replace(/^\/ebooks\//, "").split("/");
  const filename = segments.join("_") + ".epub";
  return `${SE_BASE}${urlPath}/downloads/${filename}?source=feed`;
}

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const path = url.searchParams.get("path");

  if (!path) {
    throw new Response("Missing path parameter", { status: 400 });
  }

  if (!isValidEbookPath(path)) {
    throw new Response("Invalid path parameter", { status: 400 });
  }

  const catalog = await getCatalog(request.signal);
  const downloadUrl = catalog
    ? catalog.find((entry) => entry.book.urlPath === path)?.epubUrl
    : deriveEpubDownloadUrl(path);
  if (!downloadUrl) throw new Response("Edition unavailable", { status: 404 });

  const res = await fetchEbookResource(downloadUrl, request.signal);
  if (
    res.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/epub+zip"
  ) {
    await res.body?.cancel();
    throw new Response("Expected an EPUB download", { status: 502 });
  }

  return new Response(res.body, {
    headers: {
      "Content-Type": "application/epub+zip",
      "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
    },
  });
}
