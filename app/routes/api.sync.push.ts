import { requireAuth } from "~/lib/database/auth-middleware";
import { upsertUser } from "~/lib/database/user/user";
import { processEntry } from "~/lib/sync/push-entry.server";
import type { SyncPushRequest, SyncPushResponse } from "~/lib/sync/types";

export async function action({ request }: { request: Request }) {
  if (!process.env.DATABASE_URL) {
    return Response.json({ error: "Sync not configured" }, { status: 503 });
  }

  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  const { userId } = await requireAuth(request);

  let body: SyncPushRequest;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body.changes || !Array.isArray(body.changes)) {
    return Response.json({ error: "Missing or invalid 'changes' array" }, { status: 400 });
  }

  const entityOrder: Record<string, number> = {
    book: 0,
    position: 1,
    highlight: 2,
    bookmark: 3,
    page_anchor: 4,
    notebook: 5,
    chat_session: 6,
    chat_message: 7,
    settings: 8,
  };
  const sortedChanges = [...body.changes].sort(
    (a, b) => (entityOrder[a.entity] ?? 99) - (entityOrder[b.entity] ?? 99),
  );

  const accepted: SyncPushResponse["accepted"] = [];
  const rejected: SyncPushResponse["rejected"] = [];

  for (const entry of sortedChanges) {
    try {
      const result = await processEntry(userId, entry);
      if (result.accepted) {
        accepted.push(
          result.canonicalId ? { id: entry.id, canonicalId: result.canonicalId } : { id: entry.id },
        );
      } else {
        rejected.push({ id: entry.id, reason: result.reason ?? "Unknown error" });
      }
    } catch (err) {
      console.error(`[sync/push] Error processing entry ${entry.id}:`, err);
      rejected.push({
        id: entry.id,
        reason: err instanceof Error ? err.message : "Internal error",
      });
    }
  }

  if (accepted.length > 0) {
    await upsertUser(userId);
  }

  const response: SyncPushResponse = {
    accepted,
    rejected,
    serverTimestamp: new Date().toISOString(),
  };

  return Response.json(response);
}
