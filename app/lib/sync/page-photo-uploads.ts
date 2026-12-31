import { PageAnchorService } from "~/lib/stores/page-anchor-store";

let active: Promise<void> | null = null;

async function uploadPending(isStopped: () => boolean): Promise<void> {
  for (const { id, blob } of await PageAnchorService.getPendingPhotos()) {
    if (isStopped()) return;
    const response = await fetch(`/api/page-photos/${id}`, {
      method: "PUT",
      headers: { "Content-Type": blob.type },
      body: blob,
    });
    if (response.ok) await PageAnchorService.markPhotoUploaded(id);
    else if (response.status !== 409)
      throw new Error(`Page photo upload failed with status ${response.status}`);
  }
}

export function uploadPendingPagePhotos(isStopped: () => boolean): Promise<void> {
  active ??= uploadPending(isStopped).finally(() => {
    active = null;
  });
  return active;
}
