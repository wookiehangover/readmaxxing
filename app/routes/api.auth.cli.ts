import { privateJson } from "~/lib/private-json";
import { SESSION_MAX_AGE_SECONDS } from "~/lib/auth-config";
import { requireAuth } from "~/lib/database/auth-middleware";
import { createSession } from "~/lib/database/auth/session";

export async function action({ request }: { request: Request }) {
  if (request.method !== "POST") {
    return privateJson(
      { error: "Method not allowed" },
      { status: 405, headers: { Allow: "POST" } },
    );
  }
  if (request.headers.get("Origin") !== new URL(request.url).origin) {
    return privateJson({ error: "Invalid origin" }, { status: 403 });
  }
  const { userId } = await requireAuth(request);
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);
  const session = await createSession(userId, expiresAt);
  if (!session) return privateJson({ error: "Failed to create session" }, { status: 500 });
  return privateJson(
    { token: session.id, expiresAt: session.expiresAt },
    { headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } },
  );
}
