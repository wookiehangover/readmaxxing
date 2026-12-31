import { privateJson } from "~/lib/private-json";
import { requireAuth } from "~/lib/database/auth-middleware";
import { readPagePhoto } from "~/lib/page-anchors/photo-reading.server";
import { readPagePhotoBody } from "~/lib/storage/page-photo-storage.server";

export async function action({ request }: { request: Request }) {
  if (request.method !== "POST")
    return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
  await requireAuth(request);
  const photo = await readPagePhotoBody(request);
  if (!photo) return privateJson({ error: "Send a JPEG smaller than 4 MB" }, { status: 400 });
  try {
    return privateJson(await readPagePhoto(photo));
  } catch (error) {
    console.error("[page-photos] Reading failed:", error);
    return privateJson({ error: "The photo could not be read. Try again." }, { status: 502 });
  }
}
