import { privateJson } from "~/lib/private-json";
import { generateAuthenticationOptions } from "@simplewebauthn/server";
import { getRpId, CHALLENGE_TTL_SECONDS } from "~/lib/auth-config";
import { saveChallenge } from "~/lib/database/auth/challenge";

export async function loader() {
  if (!process.env.DATABASE_URL) {
    return privateJson({ error: "Auth not configured" }, { status: 503 });
  }

  const options = await generateAuthenticationOptions({
    rpID: getRpId(),
    allowCredentials: [],
    userVerification: "required",
  });

  const expiresAt = new Date(Date.now() + CHALLENGE_TTL_SECONDS * 1000);
  const challengeRow = await saveChallenge({
    challenge: options.challenge,
    type: "authentication",
    expiresAt,
  });

  return privateJson({
    options,
    challengeId: challengeRow?.id ?? null,
  });
}
