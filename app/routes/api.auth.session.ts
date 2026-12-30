import { privateJson } from "~/lib/private-json";
import { getSessionFromRequest, renewSessionIfStale } from "~/lib/database/auth-middleware";
import { getUser } from "~/lib/database/user/user";

export async function loader({ request }: { request: Request }) {
  if (!process.env.DATABASE_URL) {
    return privateJson({ user: null }, { status: 401 });
  }

  const sessionInfo = await getSessionFromRequest(request);
  if (!sessionInfo) {
    return privateJson({ user: null }, { status: 401 });
  }

  const user = await getUser(sessionInfo.userId);
  if (!user) {
    return privateJson({ user: null }, { status: 401 });
  }

  const headers = new Headers();
  await renewSessionIfStale(headers, sessionInfo);

  return privateJson(
    {
      user: {
        id: user.id,
        displayName: user.displayName,
      },
    },
    { headers },
  );
}
