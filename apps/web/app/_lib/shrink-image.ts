/**
 * Shrinking a picture in the browser, before it is ever sent. Every upload on the site goes through this, so a phone
 * photo arrives as a few hundred kilobytes instead of four megabytes, and the free database never fills up with
 * pictures nobody needs at full size.
 *
 * `createImageBitmap` is the fast path; older iOS Safari has no usable one, so the image element is the fallback.
 * Without it those phones would fail every upload.
 */
export type ShrunkImage = { data: string; mimeType: 'image/jpeg'; width: number; height: number };

async function decode(
  file: File | Blob,
): Promise<{ source: CanvasImageSource; width: number; height: number; release: () => void } | null> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (bitmap) return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close?.() };
  const url = URL.createObjectURL(file);
  return await new Promise((resolve) => {
    const img = new Image();
    img.onload = () =>
      resolve({ source: img, width: img.naturalWidth, height: img.naturalHeight, release: () => URL.revokeObjectURL(url) });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

/**
 * The picture at no more than `maxEdge` pixels on its long side, as JPEG. A card asks for 480 and a banner for 1400,
 * so the same photo can be sent twice: once for the page and once for a small frame.
 */
export async function shrinkImage(file: File | Blob, maxEdge: number, quality: number): Promise<ShrunkImage | null> {
  const decoded = await decode(file);
  if (!decoded) return null;
  const scale = Math.min(1, maxEdge / Math.max(decoded.width, decoded.height));
  const width = Math.max(1, Math.round(decoded.width * scale));
  const height = Math.max(1, Math.round(decoded.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    decoded.release();
    return null;
  }
  // A white ground, so a transparent PNG does not turn black once it becomes a JPEG.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(decoded.source, 0, 0, width, height);
  decoded.release();
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  if (!/^data:image\/jpeg;base64,./.test(dataUrl)) return null;
  return { data: dataUrl.replace(/^data:image\/jpeg;base64,/, ''), mimeType: 'image/jpeg', width, height };
}
