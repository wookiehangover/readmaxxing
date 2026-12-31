import { privateJson } from "~/lib/private-json";
import { getSessionFromRequest, clearSessionCookie } from "~/lib/database/auth-middleware";
import { deleteSession } from "~/lib/database/auth/session";

export async function action({ request }: { request: Request }) {
  if (!process.env.DATABASE_URL) {
    return privateJson({ error: "Auth not configured" }, { status: 503 });
  }

  if (request.method !== "POST") {
    return privateJson(
      { error: "Method not allowed" },
      { status: 405, headers: { Allow: "POST" } },
    );
  }

  const headers = new Headers();

  const sessionInfo = await getSessionFromRequest(request);
  if (sessionInfo) {
    const cookieHeader = request.headers.get("Cookie");
    const sessionId = cookieHeader
      ?.split(";")
      .map((c) => c.trim())
      .find((c) => c.startsWith("readmax_session="))
      ?.slice("readmax_session=".length);

    if (sessionId) {
      await deleteSession(sessionId);
    }
  }

  clearSessionCookie(headers);

  return privateJson({ success: true }, { headers });
}
