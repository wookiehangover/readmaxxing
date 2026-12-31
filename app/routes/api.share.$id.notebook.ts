import { privateJson } from "~/lib/private-json";
import { getNotebookMarkdownForUser } from "~/lib/database/annotation/notebook";
import { getShareLink, type ShareLinkRow } from "~/lib/database/share/share-link";

interface ValidationResult {
  shareLink?: ShareLinkRow;
  response?: Response;
}

function isExpired(shareLink: ShareLinkRow): boolean {
  return shareLink.expiresAt != null && shareLink.expiresAt.getTime() <= Date.now();
}

function isExhausted(shareLink: ShareLinkRow): boolean {
  return shareLink.maxUses != null && shareLink.useCount >= shareLink.maxUses;
}

async function validateSharedChatsLink(id: string): Promise<ValidationResult> {
  const shareLink = await getShareLink(id);
  if (!shareLink)
    return { response: privateJson({ error: "Share link not found" }, { status: 404 }) };
  if (isExpired(shareLink)) {
    return { response: privateJson({ error: "Share link expired" }, { status: 410 }) };
  }
  if (isExhausted(shareLink)) {
    return { response: privateJson({ error: "Share link exhausted" }, { status: 410 }) };
  }
  if (!shareLink.shareChats) {
    return { response: privateJson({ error: "Shared chats are disabled" }, { status: 403 }) };
  }
  return { shareLink };
}

export async function loader({ params }: { params: { id: string } }) {
  if (!process.env.DATABASE_URL) {
    return privateJson({ error: "Sync not configured" }, { status: 503 });
  }

  const validation = await validateSharedChatsLink(params.id);
  if (validation.response) return validation.response;
  const shareLink = validation.shareLink;
  if (!shareLink) return privateJson({ error: "Share link not found" }, { status: 404 });

  const markdown = await getNotebookMarkdownForUser(shareLink.userId, shareLink.bookId);
  return privateJson({ markdown });
}
