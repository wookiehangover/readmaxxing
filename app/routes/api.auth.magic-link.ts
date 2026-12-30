import { privateJson } from "~/lib/private-json";
import type { Route } from "./+types/api.auth.magic-link";
import { getRpOrigin, MAGIC_LINK_TTL_SECONDS } from "~/lib/auth-config";
import { generateMagicLinkToken } from "~/lib/auth-token.server";
import { requireAuth } from "~/lib/database/auth-middleware";
import { replaceMagicLinkForUser } from "~/lib/database/auth/magic-link";

export async function action({ request }: Route.ActionArgs) {
  if (!process.env.DATABASE_URL) {
    return privateJson({ error: "Auth not configured" }, { status: 503 });
  }

  if (request.method !== "POST") {
    return privateJson(
      { error: "Method not allowed" },
      { status: 405, headers: { Allow: "POST" } },
    );
  }

  const { userId } = await requireAuth(request);
  const { token, tokenHash } = generateMagicLinkToken();
  const expiresAt = new Date(Date.now() + MAGIC_LINK_TTL_SECONDS * 1000);

  const magicLink = await replaceMagicLinkForUser({ userId, tokenHash, expiresAt });
  if (!magicLink) {
    return privateJson({ error: "Failed to create magic link" }, { status: 500 });
  }

  return privateJson({
    url: `${getRpOrigin()}/api/auth/magic-link/consume?token=${token}`,
    expiresAt: expiresAt.toISOString(),
  });
}
