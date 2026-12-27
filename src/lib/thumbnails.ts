import { getScreenshot } from './db';

const cache = new Map<string, Promise<string | null>>();

/**
 * Downscale a screenshot blob into a small JPEG data URL for compact previews.
 * The original full screenshot stays in IndexedDB for the dashboard.
 */
export async function createThumbnailDataUrl(blob: Blob, maxWidth = 112): Promise<string | null> {
  try {
    const bitmap = await createImageBitmap(blob);
    try {
      const scale = Math.min(1, maxWidth / Math.max(1, bitmap.width));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) return null;
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'medium';
      context.drawImage(bitmap, 0, 0, width, height);
      return canvas.toDataURL('image/jpeg', 0.68);
    } finally {
      bitmap.close();
    }
  } catch {
    return null;
  }
}

/** Load and cache a low-resolution thumbnail for a saved item's screenshot. */
export function getRecentThumbnail(id: string): Promise<string | null> {
  let pending = cache.get(id);
  if (!pending) {
    pending = getScreenshot(id)
      .then((record) => (record?.blob ? createThumbnailDataUrl(record.blob) : null))
      .catch(() => null);
    cache.set(id, pending);
  }
  return pending;
}
