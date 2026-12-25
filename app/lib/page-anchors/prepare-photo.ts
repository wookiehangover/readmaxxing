const PHOTO_TYPE = "image/jpeg";
const MAX_BYTES = 4 * 1024 * 1024;
const ATTEMPTS = [
  { side: 2400, quality: 0.86 },
  { side: 2000, quality: 0.78 },
  { side: 1600, quality: 0.7 },
] as const;

export class UnsupportedPhotoError extends Error {}

export async function preparePhoto(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
    throw new UnsupportedPhotoError("This file cannot be opened here. Use a JPEG or PNG photo.");
  });
  try {
    for (const { side, quality } of ATTEMPTS) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      const context = canvas.getContext("2d");
      if (!context) break;
      context.fillStyle = "white";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, PHOTO_TYPE, quality),
      );
      if (blob && blob.size <= MAX_BYTES) return blob;
    }
  } finally {
    bitmap.close();
  }
  throw new Error("This photo could not be prepared. Try a smaller one.");
}
