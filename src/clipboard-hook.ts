/**
 * Main-world clipboard hook for PostVault.
 *
 * Runs at document_start on LinkedIn in the page's MAIN world. Forwards copied
 * text via window.postMessage ONLY while PostVault is actively waiting for a
 * "Copy link to post" action (document.documentElement.dataset.postvaultPending === '1').
 * Always invokes the original clipboard behavior.
 *
 * Captures every copy mechanism LinkedIn may use:
 *  - navigator.clipboard.writeText / navigator.clipboard.write
 *  - legacy document.execCommand('copy') via the document copy event
 */
(() => {
  const FLAG = '__postvaultClipboardHookInstalled';
  const MARK = '__postvaultClipboardWrapped';
  const w = window as unknown as Record<string, unknown>;
  if (w[FLAG]) return;
  w[FLAG] = true;

  const isPending = () => {
    try {
      return document.documentElement?.dataset?.postvaultPending === '1';
    } catch {
      return false;
    }
  };

  const forward = (text: unknown) => {
    if (!isPending() || typeof text !== 'string' || !text.trim()) return;
    try {
      window.postMessage({ source: 'postvault-clipboard-hook', text }, window.location.origin);
    } catch {
      // Never interfere with the page's copy behavior.
    }
  };

  const wrapClipboard = (): boolean => {
    let clipboard: Clipboard | undefined;
    try {
      clipboard = navigator.clipboard;
    } catch {
      clipboard = undefined;
    }
    if (!clipboard) return false;
    let wrapped = false;

    if (typeof clipboard.writeText === 'function' && !(clipboard.writeText as unknown as Record<string, unknown>)[MARK]) {
      const originalWriteText = clipboard.writeText.bind(clipboard);
      const patchedWriteText = function patchedWriteText(text: string): Promise<void> {
        forward(text);
        return originalWriteText(text);
      };
      (patchedWriteText as unknown as Record<string, unknown>)[MARK] = true;
      try {
        clipboard.writeText = patchedWriteText;
        wrapped = true;
      } catch {
        // Ignore non-writable clipboard objects.
      }
    }

    if (typeof clipboard.write === 'function' && !(clipboard.write as unknown as Record<string, unknown>)[MARK]) {
      const originalWrite = clipboard.write.bind(clipboard);
      const patchedWrite = function patchedWrite(items: ClipboardItems): Promise<void> {
        try {
          const item = items?.[0];
          if (item && typeof item.getType === 'function') {
            void item
              .getType('text/plain')
              .then((blob) => blob.text())
              .then(forward)
              .catch(() => undefined);
          }
        } catch {
          // Ignore extraction failures.
        }
        return originalWrite(items);
      };
      (patchedWrite as unknown as Record<string, unknown>)[MARK] = true;
      try {
        clipboard.write = patchedWrite;
        wrapped = true;
      } catch {
        // Ignore non-writable clipboard objects.
      }
    }
    return wrapped;
  };

  // navigator.clipboard may not be exposed yet at document_start; retry once the document exists.
  if (!wrapClipboard()) {
    document.addEventListener('DOMContentLoaded', () => wrapClipboard(), { once: true });
    window.addEventListener('load', () => wrapClipboard(), { once: true });
  }

  // Legacy copy path: LinkedIn may create a temporary textarea and call execCommand('copy').
  // Record the text being copied while a PostVault lookup is waiting.
  const readCopySource = (event?: ClipboardEvent): string => {
    try {
      const fromEvent = event?.clipboardData?.getData('text/plain');
      if (fromEvent) return fromEvent;
    } catch {
      // Ignore clipboardData access errors.
    }
    try {
      const selected = document.getSelection()?.toString();
      if (selected) return selected;
    } catch {
      // Ignore selection access errors.
    }
    try {
      const active = document.activeElement;
      if (active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement) {
        const start = active.selectionStart ?? 0;
        const end = active.selectionEnd ?? active.value.length;
        const value = active.value.slice(start, end);
        if (value) return value;
      }
    } catch {
      // Ignore form control access errors.
    }
    // Some copy helpers leave a temporary off-DOM/hidden textarea unfocused; scan for a
    // short text value carrying a LinkedIn post link only while a lookup is pending.
    try {
      for (const element of Array.from(document.querySelectorAll('textarea, input[type="text"], input:not([type])'))) {
        if (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement) {
          const value = element.value?.trim() ?? '';
          if (value && value.length <= 2000 && /linkedin\.com\/(?:posts|feed\/update)\//i.test(value)) return value;
        }
      }
    } catch {
      // Ignore scan errors.
    }
    return '';
  };

  const onCopy = (event: Event) => {
    if (!isPending()) return;
    const text = readCopySource(event as ClipboardEvent);
    if (text) forward(text.trim());
  };
  document.addEventListener('copy', onCopy, true);
})();
