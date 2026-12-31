import { privateJson, readJsonObject } from "~/lib/private-json";
import { verifyRegistrationResponse } from "@simplewebauthn/server";
import type { RegistrationResponseJSON } from "@simplewebauthn/server";
import { getRpId, getRpOrigin, SESSION_MAX_AGE_SECONDS } from "~/lib/auth-config";
import { getChallenge, deleteChallenge } from "~/lib/database/auth/challenge";
import { savePasskey } from "~/lib/database/auth/passkey";
import { createSession } from "~/lib/database/auth/session";
import { setSessionCookie } from "~/lib/database/auth-middleware";

interface RegisterVerifyBody {
  challengeId: string;
  userId: string;
  response: RegistrationResponseJSON;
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

  const body = (await readJsonObject(request)) as RegisterVerifyBody | null;
  if (!body) {
    return privateJson({ error: "Invalid JSON body" }, { status: 400 });
  }
  const { challengeId, userId, response } = body;

  if (
    typeof challengeId !== "string" ||
    !challengeId.trim() ||
    typeof userId !== "string" ||
    !userId.trim() ||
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

  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response,
      expectedChallenge: challengeRow.challenge,
      expectedOrigin: getRpOrigin(),
      expectedRPID: getRpId(),
    });
  } catch (err) {
    return privateJson({ error: "Verification failed", detail: String(err) }, { status: 400 });
  }

  if (!verification.verified || !verification.registrationInfo) {
    return privateJson({ error: "Registration not verified" }, { status: 400 });
  }

  const { credential } = verification.registrationInfo;

  await savePasskey({
    id: credential.id,
    userId,
    publicKey: Buffer.from(credential.publicKey),
    webauthnUserId: userId,
    counter: credential.counter,
    deviceType: verification.registrationInfo.credentialDeviceType ?? null,
    backedUp: verification.registrationInfo.credentialBackedUp ?? false,
    transports: credential.transports?.join(",") ?? null,
  });

  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);
  const session = await createSession(userId, expiresAt);
  if (!session) {
    return privateJson({ error: "Failed to create session" }, { status: 500 });
  }

  const headers = new Headers();
  setSessionCookie(headers, session.id);

  return privateJson({ verified: true, userId }, { headers });
}
