/** Browser-side screenshot cropping and lightweight visual analysis (side panel only). */

export interface CropRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface CaptureViewport {
  width: number;
  height: number;
  dpr?: number;
}

export interface CapturedImage {
  blob: Blob;
  width: number;
  height: number;
  mime: string;
  bytes: number;
  brightness: number;
  palette: string[];
}

const MAX_WIDTH = 1600;
const JPEG_QUALITY = 0.9;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('The browser screenshot could not be decoded.'));
    img.src = src;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('The screenshot could not be encoded.'));
      },
      'image/jpeg',
      JPEG_QUALITY,
    );
  });
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function analyzeCanvas(canvas: HTMLCanvasElement): { brightness: number; palette: string[] } {
  const sample = document.createElement('canvas');
  sample.width = 64;
  sample.height = 64;
  const ctx = sample.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { brightness: 0.5, palette: [] };
  ctx.drawImage(canvas, 0, 0, 64, 64);
  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, 64, 64).data;
  } catch {
    return { brightness: 0.5, palette: [] };
  }
  let luminanceSum = 0;
  let count = 0;
  const buckets = new Map<string, { count: number; r: number; g: number; b: number }>();
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const a = data[i + 3];
    if (a < 128) continue;
    luminanceSum += (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    count += 1;
    // Quantise to 32-level buckets for a stable, tiny palette.
    const key = `${r >> 5}-${g >> 5}-${b >> 5}`;
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.count += 1;
      bucket.r += r;
      bucket.g += g;
      bucket.b += b;
    } else {
      buckets.set(key, { count: 1, r, g, b });
    }
  }
  const palette = [...buckets.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 3)
    .map((bucket) => {
      const hex = (value: number) => Math.round(value / bucket.count).toString(16).padStart(2, '0');
      return `#${hex(bucket.r)}${hex(bucket.g)}${hex(bucket.b)}`;
    });
  return { brightness: count > 0 ? Math.round((luminanceSum / count) * 100) / 100 : 0.5, palette };
}

function finishCanvas(canvas: HTMLCanvasElement): Promise<CapturedImage> {
  const { brightness, palette } = analyzeCanvas(canvas);
  return canvasToBlob(canvas).then((blob) => ({
    blob,
    width: canvas.width,
    height: canvas.height,
    mime: blob.type || 'image/jpeg',
    bytes: blob.size,
    brightness,
    palette,
  }));
}

/** Crop the captured tab image (device pixels) to a post's CSS-pixel viewport rectangle. */
export async function cropScreenshot(dataUrl: string, rect: CropRect, viewport: CaptureViewport): Promise<CapturedImage> {
  const img = await loadImage(dataUrl);
  const viewW = viewport.width > 0 ? viewport.width : img.naturalWidth;
  const viewH = viewport.height > 0 ? viewport.height : img.naturalHeight;
  const scaleX = img.naturalWidth / viewW;
  const scaleY = img.naturalHeight / viewH;

  const sx = clamp(Math.round(rect.left * scaleX), 0, img.naturalWidth - 1);
  const sy = clamp(Math.round(rect.top * scaleY), 0, img.naturalHeight - 1);
  const sw = clamp(Math.round(rect.width * scaleX), 1, img.naturalWidth - sx);
  const sh = clamp(Math.round(rect.height * scaleY), 1, img.naturalHeight - sy);

  const scale = Math.min(1, MAX_WIDTH / sw);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(sw * scale));
  canvas.height = Math.max(1, Math.round(sh * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable in this browser context.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return finishCanvas(canvas);
}

/** Downscale a full visible-tab capture for page bookmarks. */
export async function normalizeFullScreenshot(dataUrl: string): Promise<CapturedImage> {
  const img = await loadImage(dataUrl);
  const scale = Math.min(1, MAX_WIDTH / img.naturalWidth);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable in this browser context.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return finishCanvas(canvas);
}

/** Decode an arbitrary image blob (e.g. a screenshot the user picked from disk), downscale and analyse it. */
export async function analyzeImageBlob(blob: Blob): Promise<CapturedImage> {
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImage(url);
    const scale = Math.min(1, MAX_WIDTH / img.naturalWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is unavailable in this browser context.');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return finishCanvas(canvas);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Capture the visible tab through the extension API (requires activeTab or host permission). */
export async function captureVisibleTab(windowId: number): Promise<string> {
  return chrome.tabs.captureVisibleTab(windowId, { format: 'jpeg', quality: 95 });
}
