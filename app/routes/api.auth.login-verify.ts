import { privateJson, readJsonObject } from "~/lib/private-json";
import { verifyAuthenticationResponse } from "@simplewebauthn/server";
import type { AuthenticationResponseJSON } from "@simplewebauthn/server";
import { getRpId, getRpOrigin, SESSION_MAX_AGE_SECONDS } from "~/lib/auth-config";
import { getChallenge, deleteChallenge } from "~/lib/database/auth/challenge";
import {
  getPasskeyById,
  touchPasskeyLastUsed,
  updatePasskeyCounter,
} from "~/lib/database/auth/passkey";
import { createSession } from "~/lib/database/auth/session";
import { getUser } from "~/lib/database/user/user";
import { setSessionCookie } from "~/lib/database/auth-middleware";

interface LoginVerifyBody {
  challengeId: string;
  response: AuthenticationResponseJSON;
}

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

  const body = (await readJsonObject(request)) as LoginVerifyBody | null;
  if (!body) {
    return privateJson({ error: "Invalid JSON body" }, { status: 400 });
  }
  const { challengeId, response } = body;

  if (
    typeof challengeId !== "string" ||
    !challengeId.trim() ||
    typeof response?.id !== "string" ||
    !response.id.trim()
  ) {
    return privateJson({ error: "Missing required fields" }, { status: 400 });
  }

  const challengeRow = await getChallenge(challengeId);
  if (!challengeRow) {
    return privateJson({ error: "Challenge not found or expired" }, { status: 400 });
  }

  await deleteChallenge(challengeId);

  const passkey = await getPasskeyById(response.id);
  if (!passkey) {
    return privateJson({ error: "Passkey not found" }, { status: 400 });
  }

  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge: challengeRow.challenge,
      expectedOrigin: getRpOrigin(),
      expectedRPID: getRpId(),
      credential: {
        id: passkey.id,
        publicKey: new Uint8Array(passkey.publicKey),
        counter: passkey.counter,
        transports: passkey.transports
          ? (passkey.transports.split(",") as AuthenticatorTransport[])
          : undefined,
      },
    });
  } catch (err) {
    return privateJson({ error: "Verification failed", detail: String(err) }, { status: 400 });
  }

  if (!verification.verified) {
    return privateJson({ error: "Authentication not verified" }, { status: 400 });
  }

  await updatePasskeyCounter(passkey.id, verification.authenticationInfo.newCounter);
  await touchPasskeyLastUsed(passkey.id);

  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);
  const session = await createSession(passkey.userId, expiresAt);
  if (!session) {
    return privateJson({ error: "Failed to create session" }, { status: 500 });
  }

  const user = await getUser(passkey.userId);

  const headers = new Headers();
  setSessionCookie(headers, session.id);

  return privateJson(
    {
      verified: true,
      user: user ? { id: user.id, displayName: user.displayName } : null,
    },
    { headers },
  );
}
