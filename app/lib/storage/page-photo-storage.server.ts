import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { del, get, put } from "@vercel/blob";
import { z } from "zod";
import { useLocalFileStorage } from "~/lib/storage/local-file-storage.server";

export const PAGE_PHOTO_TYPE = "image/jpeg";
export const MAX_PAGE_PHOTO_BYTES = 4 * 1024 * 1024;

const uuid = z.uuid();

function photoPathname(userId: string, photoId: string): string {
  return `page-photos/${uuid.parse(userId)}/${uuid.parse(photoId)}.jpg`;
}

function localPath(pathname: string): string {
  return join(process.cwd(), "data", "blob", pathname);
}

export function isPagePhotoId(value: string | undefined): value is string {
  return uuid.safeParse(value).success;
}

export async function readPagePhotoBody(request: Request): Promise<Uint8Array | null> {
  if (request.headers.get("Content-Type") !== PAGE_PHOTO_TYPE) return null;
  if (Number(request.headers.get("Content-Length")) > MAX_PAGE_PHOTO_BYTES) return null;
  if (!request.body) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of request.body) {
    size += chunk.byteLength;
    if (size > MAX_PAGE_PHOTO_BYTES) return null;
    chunks.push(chunk);
  }
  const data = new Uint8Array(Buffer.concat(chunks));
  const isJpeg = data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  return isJpeg ? data : null;
}

export async function savePagePhoto(
  userId: string,
  photoId: string,
  data: Uint8Array,
): Promise<void> {
  const pathname = photoPathname(userId, photoId);
  if (!useLocalFileStorage()) {
    await put(pathname, Buffer.from(data), {
      access: "private",
      contentType: PAGE_PHOTO_TYPE,
      addRandomSuffix: false,
      allowOverwrite: true,
    });
    return;
  }
  const path = localPath(pathname);
  await mkdir(join(path, ".."), { recursive: true, mode: 0o700 });
  await writeFile(path, data, { mode: 0o600 });
}

export async function loadPagePhoto(userId: string, photoId: string): Promise<BodyInit | null> {
  const pathname = photoPathname(userId, photoId);
  if (!useLocalFileStorage()) {
    const result = await get(pathname, { access: "private" });
    return result?.statusCode === 200 ? result.stream : null;
  }
  try {
    return new Uint8Array(await readFile(localPath(pathname)));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function deletePagePhoto(userId: string, photoId: string): Promise<void> {
  const pathname = photoPathname(userId, photoId);
  if (useLocalFileStorage()) await rm(localPath(pathname), { force: true });
  else await del(pathname);
}
