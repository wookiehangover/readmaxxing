import { privateJson } from "~/lib/private-json";
import { requireAuth } from "~/lib/database/auth-middleware";
import { isLivePageAnchor } from "~/lib/database/annotation/page-anchor";
import {
  deletePagePhoto,
  isPagePhotoId,
  loadPagePhoto,
  PAGE_PHOTO_TYPE,
  readPagePhotoBody,
  savePagePhoto,
} from "~/lib/storage/page-photo-storage.server";

interface PagePhotoArgs {
  request: Request;
  params: { id?: string };
}

export async function loader({ request, params }: PagePhotoArgs) {
  const { userId } = await requireAuth(request);
  if (!isPagePhotoId(params.id)) return privateJson({ error: "Not found" }, { status: 404 });
  const photo = await loadPagePhoto(userId, params.id);
  if (!photo) return privateJson({ error: "Not found" }, { status: 404 });
  return new Response(photo, {
    headers: { "Content-Type": PAGE_PHOTO_TYPE, "Cache-Control": "private, no-store" },
  });
}

export async function action({ request, params }: PagePhotoArgs) {
  if (request.method !== "PUT")
    return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, PUT" } });
  const { userId } = await requireAuth(request);
  if (!isPagePhotoId(params.id)) return privateJson({ error: "Not found" }, { status: 404 });
  const photo = await readPagePhotoBody(request);
  if (!photo) return privateJson({ error: "Send a JPEG smaller than 4 MB" }, { status: 400 });
  const noRecord = () => privateJson({ error: "This photo has no page record" }, { status: 409 });
  if (!(await isLivePageAnchor(userId, params.id))) return noRecord();
  await savePagePhoto(userId, params.id, photo);
  if (!(await isLivePageAnchor(userId, params.id))) {
    await deletePagePhoto(userId, params.id);
    return noRecord();
  }
  return privateJson({ ok: true });
}
