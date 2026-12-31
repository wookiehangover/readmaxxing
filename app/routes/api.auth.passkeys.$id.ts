import { privateJson } from "~/lib/private-json";
import { requireAuth } from "~/lib/database/auth-middleware";
import {
  deletePasskeyIfNotLast,
  getPasskeyById,
  updatePasskeyName,
} from "~/lib/database/auth/passkey";

interface ActionArgs {
  request: Request;
  params: { id: string };
}

async function getOwnedPasskey(id: string, userId: string) {
  const passkey = await getPasskeyById(id);
  return passkey?.userId === userId ? passkey : null;
}

export async function action({ request, params }: ActionArgs) {
  if (!process.env.DATABASE_URL) {
    return privateJson({ error: "Auth not configured" }, { status: 503 });
  }

  if (request.method !== "PATCH" && request.method !== "DELETE") {
    return privateJson(
      { error: "Method not allowed" },
      { status: 405, headers: { Allow: "PATCH, DELETE" } },
    );
  }

  const { userId } = await requireAuth(request);
  const passkey = await getOwnedPasskey(params.id, userId);
  if (!passkey) {
    return privateJson({ error: "Passkey not found" }, { status: 404 });
  }

  if (request.method === "DELETE") {
    const result = await deletePasskeyIfNotLast(passkey.id, userId);
    if (result === "last_passkey") {
      return privateJson({ error: "Cannot remove the last passkey" }, { status: 400 });
    }
    if (result === "not_found") {
      return privateJson({ error: "Passkey not found" }, { status: 404 });
    }
    return privateJson({ ok: true });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return privateJson({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("name" in body) ||
    (typeof body.name !== "string" && body.name !== null)
  ) {
    return privateJson({ error: "name must be a string or null" }, { status: 400 });
  }

  const updated = await updatePasskeyName(passkey.id, userId, body.name);
  return updated
    ? privateJson({ ok: true })
    : privateJson({ error: "Passkey not found" }, { status: 404 });
}
