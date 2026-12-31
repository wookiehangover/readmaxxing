import { privateJson, readJsonObject } from "~/lib/private-json";
import { nanoid } from "nanoid";
import { requireAuth } from "~/lib/database/auth-middleware";
import { getBookByIdForUser } from "~/lib/database/book/book";
import { createShareLink } from "~/lib/database/share/share-link";

interface CreateShareRequestBody {
  bookId?: unknown;
  maxUses?: unknown;
  shareChats?: unknown;
}

function parseCreateShareBody(body: CreateShareRequestBody) {
  if (typeof body.bookId !== "string" || body.bookId.length === 0) {
    throw privateJson({ error: "bookId is required" }, { status: 400 });
  }

  let maxUses: number | null = null;
  if (body.maxUses != null) {
    if (
      typeof body.maxUses !== "number" ||
      !Number.isSafeInteger(body.maxUses) ||
      body.maxUses < 1 ||
      body.maxUses > 2147483647
    ) {
      throw privateJson({ error: "maxUses must be a positive integer" }, { status: 400 });
    }
    maxUses = body.maxUses;
  }

  if (body.shareChats != null && typeof body.shareChats !== "boolean") {
    throw privateJson({ error: "shareChats must be a boolean" }, { status: 400 });
  }

  return {
    bookId: body.bookId,
    maxUses,
    shareChats: body.shareChats === true,
  };
}

export async function action({ request }: { request: Request }) {
  if (request.method !== "POST") {
    return privateJson(
      { error: "Method not allowed" },
      { status: 405, headers: { Allow: "POST" } },
    );
  }

  if (!process.env.DATABASE_URL) {
    return privateJson({ error: "Sync not configured" }, { status: 503 });
  }

  const { userId } = await requireAuth(request);

  const body = (await readJsonObject(request)) as CreateShareRequestBody | null;
  if (!body) {
    return privateJson({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { bookId, maxUses, shareChats } = parseCreateShareBody(body);
  const book = await getBookByIdForUser(bookId, userId);
  if (!book || book.deletedAt) {
    return privateJson({ error: "Book not found" }, { status: 404 });
  }
  if (!book.fileBlobUrl) {
    return privateJson({ error: "Book file has not been synced" }, { status: 409 });
  }

  const id = nanoid(12);
  const shareLink = await createShareLink({ id, userId, bookId, maxUses, shareChats });
  if (!shareLink) {
    return privateJson({ error: "Failed to create share link" }, { status: 500 });
  }

  const url = new URL(`/share/${id}`, request.url).toString();
  return privateJson({ id, url });
}
