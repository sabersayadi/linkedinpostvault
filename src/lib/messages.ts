/** Message helpers shared by extension pages, the service worker and the content script. */

export interface BackgroundRequest {
  type: string;
  [key: string]: unknown;
}

/** Send a request and resolve to `undefined` when no receiver answers (e.g. during reloads). */
export function sendMessage<T = unknown>(message: BackgroundRequest): Promise<T | undefined> {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(message, (response: T | undefined) => {
        // Reading lastError prevents "Unchecked runtime.lastError" noise.
        void chrome.runtime.lastError;
        resolve(response);
      });
    } catch {
      resolve(undefined);
    }
  });
}

/** Fire-and-forget broadcast that never throws when no page is listening. */
export function broadcast(message: BackgroundRequest): void {
  try {
    const maybePromise = chrome.runtime.sendMessage(message) as unknown as Promise<unknown> | undefined;
    if (maybePromise && typeof maybePromise.catch === 'function') maybePromise.catch(() => undefined);
  } catch {
    // No receivers is fine.
  }
}

export interface RuntimeMessage {
  type?: string;
  target?: string;
  id?: string;
  [key: string]: unknown;
}

/** Subscribe to runtime messages; returns an unsubscribe function. */
export function onRuntimeMessage(handler: (message: RuntimeMessage, sender: chrome.runtime.MessageSender) => void): () => void {
  const listener = (message: RuntimeMessage, sender: chrome.runtime.MessageSender) => {
    handler(message, sender);
  };
  chrome.runtime.onMessage.addListener(listener);
  return () => chrome.runtime.onMessage.removeListener(listener);
}
