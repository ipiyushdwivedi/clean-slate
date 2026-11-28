// Turns any picture from the computer into one the e-reader's screen shows well:
// exactly the screen's size, in greys (e-ink has no colour), saved as a JPEG.
import { fitRect } from "./core/screens.ts";

export type Fit = "fill" | "fit";

export async function preparePicture(file: Blob, width: number, height: number, fit: Fit): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("This file isn't a picture this browser can open. Try a JPEG or PNG.");
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.filter = "grayscale(1)";
  ctx.imageSmoothingQuality = "high";
  const r = fitRect(bitmap.width, bitmap.height, width, height, fit);
  ctx.drawImage(bitmap, r.x, r.y, r.w, r.h);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The picture couldn't be prepared."))), "image/jpeg", 0.92),
  );
}

/** A picture copied off the e-reader, ready for an <img>. The demo's pictures are drawings (SVG). */
export function pictureUrl(bytes: Uint8Array): string {
  const head = new TextDecoder().decode(bytes.subarray(0, 64)).trimStart();
  const type = head.startsWith("<svg") || head.startsWith("<?xml") ? "image/svg+xml" : "image/jpeg";
  return URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
}
