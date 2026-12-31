import { privateJson } from "~/lib/private-json";
import type { RegistrationResponseJSON } from "@simplewebauthn/server";
import { verifyRegistrationResponse } from "@simplewebauthn/server";
import { getRpId, getRpOrigin } from "~/lib/auth-config";
import { deleteChallenge, getChallenge } from "~/lib/database/auth/challenge";
import { requireAuth } from "~/lib/database/auth-middleware";
import { savePasskey } from "~/lib/database/auth/passkey";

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

  const session = await requireAuth(request);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return privateJson({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("challengeId" in body) ||
    !("response" in body) ||
    typeof body.challengeId !== "string" ||
    !body.challengeId ||
    typeof body.response !== "object" ||
    body.response === null
  ) {
    return privateJson(
      { error: "challengeId must be a non-empty string and response must be an object" },
      { status: 400 },
    );
  }

  const {
    challengeId,
    response,
    userId: clientUserId,
  } = body as {
    challengeId: string;
    response: RegistrationResponseJSON;
    userId?: string;
  };

  if (clientUserId !== undefined && clientUserId !== session.userId) {
    return privateJson({ error: "User does not match session" }, { status: 403 });
  }

  const challengeRow = await getChallenge(challengeId);
  if (
    !challengeRow ||
    challengeRow.type !== "registration" ||
    challengeRow.userId !== session.userId
  ) {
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
  } catch (error) {
    return privateJson({ error: "Verification failed", detail: String(error) }, { status: 400 });
  }

  if (!verification.verified || !verification.registrationInfo) {
    return privateJson({ error: "Registration not verified" }, { status: 400 });
  }

  const { credential } = verification.registrationInfo;
  await savePasskey({
    id: credential.id,
    userId: session.userId,
    publicKey: Buffer.from(credential.publicKey),
    webauthnUserId: session.userId,
    counter: credential.counter,
    deviceType: verification.registrationInfo.credentialDeviceType ?? null,
    backedUp: verification.registrationInfo.credentialBackedUp ?? false,
    transports: credential.transports?.join(",") ?? null,
  });

  return privateJson({ verified: true });
}
