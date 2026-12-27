import { useEffect, useState } from 'react';
import { getScreenshot } from '../lib/db';

export type ScreenshotStatus = 'idle' | 'loading' | 'ready' | 'missing';

export interface ScreenshotState {
  url: string | null;
  status: ScreenshotStatus;
}

/**
 * Load an item's screenshot blob from IndexedDB and expose it as an object URL.
 * `status` distinguishes a pending load from a record whose blob is absent, so
 * views can show a stable fallback instead of a permanent skeleton.
 */
export function useScreenshotUrl(id: string | undefined | null, enabled: boolean): ScreenshotState {
  const [state, setState] = useState<ScreenshotState>({ url: null, status: enabled && id ? 'loading' : 'idle' });
  useEffect(() => {
    if (!id || !enabled) {
      setState({ url: null, status: 'idle' });
      return undefined;
    }
    let alive = true;
    let created: string | null = null;
    setState({ url: null, status: 'loading' });
    getScreenshot(id)
      .then((record) => {
        if (!alive) return;
        if (!record?.blob) {
          setState({ url: null, status: 'missing' });
          return;
        }
        created = URL.createObjectURL(record.blob);
        setState({ url: created, status: 'ready' });
      })
      .catch(() => {
        if (alive) setState({ url: null, status: 'missing' });
      });
    return () => {
      alive = false;
      if (created) URL.revokeObjectURL(created);
    };
  }, [id, enabled]);
  return state;
}
