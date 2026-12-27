/**
 * Pure planning helpers for the stitched inline post screenshot.
 *
 * The content script scrolls a post through the viewport and captures overlapping
 * viewport segments. These helpers keep the cap, overlap and output sizing logic
 * testable without a browser.
 */

export const STITCH_MAX_VIEWPORTS = 4;
export const STITCH_OVERLAP = 96;
export const STITCH_TOP_GAP = 8;
export const SCREENSHOT_MAX_WIDTH = 800;
export const SCREENSHOT_JPEG_QUALITY = 0.68;

/** Total post height (CSS px) that the stitch may cover: at most four viewport heights. */
export function stitchHeightCap(viewportHeight: number, postHeight: number): number {
  const viewport = Math.max(1, Math.round(viewportHeight));
  const post = Math.max(1, Math.round(postHeight));
  return Math.max(1, Math.min(post, viewport * STITCH_MAX_VIEWPORTS));
}

/**
 * Offset where the next segment should begin so it overlaps the one that just
 * ended. Returns null when no forward progress is possible.
 */
export function nextStitchOffset(segmentEnd: number, segmentStart: number, overlap = STITCH_OVERLAP): number | null {
  const safeOverlap = Math.max(0, Math.round(overlap));
  const next = Math.round(segmentEnd - safeOverlap);
  return next > Math.round(segmentStart) ? next : null;
}

/** Output dimensions after downscaling to the maximum width without ever upscaling. */
export function fitStitchDimensions(
  width: number,
  height: number,
  maxWidth = SCREENSHOT_MAX_WIDTH,
): { width: number; height: number } {
  const safeWidth = Math.max(1, Math.round(width));
  const safeHeight = Math.max(1, Math.round(height));
  const safeMax = Math.max(1, Math.round(maxWidth));
  const scale = Math.min(1, safeMax / safeWidth);
  return {
    width: Math.max(1, Math.round(safeWidth * scale)),
    height: Math.max(1, Math.round(safeHeight * scale)),
  };
}
