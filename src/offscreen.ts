/**
 * Offscreen document: the only place with a DOM + Web Workers available to the
 * background service worker. Runs Tesseract.js fully on-device.
 */

import Tesseract from 'tesseract.js';
import { getScreenshot } from './lib/db';

let workerPromise: Promise<Tesseract.Worker> | null = null;

async function getWorker(): Promise<Tesseract.Worker> {
  if (!workerPromise) {
    workerPromise = Tesseract.createWorker('eng', 1, {
      workerPath: chrome.runtime.getURL('vendor/tesseract/worker.min.js'),
      corePath: chrome.runtime.getURL('vendor/tesseract-core'),
      langPath: chrome.runtime.getURL('vendor/tessdata'),
      workerBlobURL: false,
      cacheMethod: 'none',
      logger: () => undefined,
      errorHandler: (error) => console.error('[PostVault OCR]', error),
    }).catch((error) => {
      workerPromise = null;
      throw error;
    });
  }
  return workerPromise;
}

async function resetWorker(): Promise<void> {
  const current = workerPromise;
  workerPromise = null;
  if (current) {
    try {
      const worker = await current;
      await worker.terminate();
    } catch {
      // Worker may already be dead.
    }
  }
}

export function normalizeOcrText(raw: string): string {
  const lines = raw
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line) => {
      if (!line) return false;
      const lettersAndDigits = line.replace(/[^\p{L}\p{N}]/gu, '').length;
      return lettersAndDigits >= 1;
    });
  const out: string[] = [];
  for (const line of lines) {
    // Tesseract sometimes repeats the same line from overlapping blocks.
    if (out[out.length - 1] === line) continue;
    out.push(line);
  }
  return out.join('\n').slice(0, 20_000);
}

export interface OcrResponse {
  ok: boolean;
  text?: string;
  confidence?: number;
  engine?: string;
  error?: string;
}

async function runOcr(id: string): Promise<OcrResponse> {
  try {
    const record = await getScreenshot(id);
    if (!record?.blob) return { ok: false, error: 'No screenshot found for this item.' };
    const worker = await getWorker();
    const result = await worker.recognize(record.blob);
    const text = normalizeOcrText(result.data.text ?? '');
    return {
      ok: true,
      text,
      confidence: Math.round(result.data.confidence ?? 0),
      engine: 'tesseract.js 7 (on-device)',
    };
  } catch (error) {
    // A failed recognition can leave the WASM worker in a bad state; rebuild it next time.
    await resetWorker();
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

chrome.runtime.onMessage.addListener((message: { target?: string; type?: string; id?: string }, _sender, sendResponse) => {
  if (!message || message.target !== 'offscreen' || message.type !== 'OCR' || !message.id) return undefined;
  runOcr(message.id)
    .then(sendResponse)
    .catch((error) => sendResponse({ ok: false, error: String(error) }));
  return true;
});
