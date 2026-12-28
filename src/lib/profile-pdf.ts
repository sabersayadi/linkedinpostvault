/**
 * Profile PDF snapshot helpers (Spike 1 — `epic-linkedin-profile-pdf-snapshots`).
 *
 * Pure helpers for canonicalizing LinkedIn `/in/` profile URLs and building a
 * combined A4 PDF from full-page profile screenshot slices + LinkedIn's
 * built-in "Save to PDF" profile document.
 */

import { PDFDocument, rgb } from 'pdf-lib';

/** A4 page dimensions in PDF points (72 pt = 1 inch). */
export const A4_WIDTH = 595.28;
export const A4_HEIGHT = 841.89;

/**
 * Normalize any LinkedIn personal profile URL (`/in/<slug>/...`) to its
 * canonical form `https://www.linkedin.com/in/<lowercased-slug>/`.
 * Returns `null` for non-`/in/` URLs (such as `/company/` or `/feed/`).
 */
export function canonicalizeProfileUrl(raw: string | undefined | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (!/(^|\.)linkedin\.com$/i.test(url.hostname)) return null;
  const match = url.pathname.match(/^\/in\/([^/?#]+)/i);
  if (!match) return null;
  let slug = match[1];
  try {
    slug = decodeURIComponent(slug);
  } catch {
    // Keep raw slug if percent-encoding is malformed.
  }
  const normalized = slug.trim().toLowerCase();
  if (!normalized) return null;
  return `https://www.linkedin.com/in/${encodeURIComponent(normalized)}/`;
}

/** Merge one or more PDF byte arrays in order into a single PDF document. */
export async function mergePdfBytes(parts: Uint8Array[]): Promise<Uint8Array> {
  if (parts.length === 0) {
    throw new Error('At least one PDF part is required to merge.');
  }
  const merged = await PDFDocument.create();
  for (const bytes of parts) {
    const doc = await PDFDocument.load(bytes);
    const pages = await merged.copyPages(doc, doc.getPageIndices());
    for (const page of pages) merged.addPage(page);
  }
  return merged.save();
}

/**
 * Build one combined A4 PDF:
 *   - First N pages: full-page profile screenshot slices (each JPEG placed on
 *     its own A4 page, scaled cleanly to fit A4 width/height with margins).
 *   - Remaining pages: every page from LinkedIn's built-in "Save to PDF" document.
 */
export async function buildCombinedProfilePdf(
  pageJpegs: Uint8Array[],
  linkedInPdfBytes: Uint8Array,
): Promise<Uint8Array> {
  if (pageJpegs.length === 0) {
    throw new Error('At least one profile screenshot page is required.');
  }
  const out = await PDFDocument.create();
  const marginX = 24;
  const marginY = 24;
  const maxW = A4_WIDTH - marginX * 2;
  const maxH = A4_HEIGHT - marginY * 2;

  for (const jpegBytes of pageJpegs) {
    const page = out.addPage([A4_WIDTH, A4_HEIGHT]);
    page.drawRectangle({ x: 0, y: 0, width: A4_WIDTH, height: A4_HEIGHT, color: rgb(1, 1, 1) });
    const img = await out.embedJpg(jpegBytes);
    const scale = Math.min(maxW / img.width, maxH / img.height, 1);
    const drawW = img.width * scale;
    const drawH = img.height * scale;
    const x = (A4_WIDTH - drawW) / 2;
    const y = A4_HEIGHT - marginY - drawH;
    page.drawImage(img, { x, y, width: drawW, height: drawH });
  }

  const linkedInDoc = await PDFDocument.load(linkedInPdfBytes);
  const pages = await out.copyPages(linkedInDoc, linkedInDoc.getPageIndices());
  for (const p of pages) out.addPage(p);

  return out.save();
}
