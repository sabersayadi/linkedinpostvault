/**
 * Selector-free save client (`postvault-fix-v2` Step 3).
 *
 * Accepts partial post data and sends it to the background worker without
 * importing any LinkedIn DOM selectors.
 */

export interface PartialPostCapture {
  postUrn?: string;
  sourceUrl?: string;
  authorName?: string;
  authorHeadline?: string;
  authorProfileUrl?: string;
  authorAvatarUrl?: string;
  text?: string;
  links?: string[];
  capture?: {
    rect: { top: number; left: number; width: number; height: number };
    viewport: { width: number; height: number; dpr: number };
  } | null;
  screenshot?: { dataUrl: string; width: number; height: number };
}

export interface SavePostResponse {
  ok?: boolean;
  id?: string;
  error?: string;
  missingFields?: string[];
  alreadySaved?: boolean;
  screenshotSaved?: boolean;
  screenshotError?: string;
}

/** Normalize partial capture values into the message payload accepted by background.ts. */
export function buildSavePostPayload(partial: PartialPostCapture): PartialPostCapture {
  return {
    postUrn: partial.postUrn,
    sourceUrl: (partial.sourceUrl ?? '').trim(),
    authorName: (partial.authorName ?? '').trim(),
    authorHeadline: (partial.authorHeadline ?? '').trim(),
    authorProfileUrl: partial.authorProfileUrl,
    authorAvatarUrl: partial.authorAvatarUrl,
    text: (partial.text ?? '').trim(),
    links: Array.isArray(partial.links) ? partial.links : [],
    capture: partial.capture,
    screenshot: partial.screenshot,
  };
}

/** Send a partial post capture to the extension background worker. */
export function sendSavePostRequest(partial: PartialPostCapture): Promise<SavePostResponse> {
  const post = buildSavePostPayload(partial);
  return new Promise((resolve, reject) => {
    try {
      chrome.runtime.sendMessage({ type: 'SAVE_POST_FROM_PAGE', post }, (response: SavePostResponse | undefined) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message || 'runtime_message_failed'));
          return;
        }
        resolve(response ?? { ok: false, error: 'Empty response from background worker.' });
      });
    } catch (error) {
      reject(error);
    }
  });
}

/** Attach a post-save resolved LinkedIn URL to an already-saved item. */
export function attachPostUrlRequest(id: string, url: string): Promise<{ ok?: boolean; url?: string; error?: string }> {
  return new Promise((resolve, reject) => {
    try {
      chrome.runtime.sendMessage({ type: 'ATTACH_POST_URL', id, url }, (response: { ok?: boolean; url?: string; error?: string } | undefined) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message || 'runtime_message_failed'));
          return;
        }
        resolve(response ?? { ok: false, error: 'Empty response from background worker.' });
      });
    } catch (error) {
      reject(error);
    }
  });
}
