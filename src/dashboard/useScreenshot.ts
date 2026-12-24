import { useEffect, useState } from 'react';
import { getScreenshot } from '../lib/db';

/** Load an item's screenshot blob from IndexedDB and expose it as an object URL. */
export function useScreenshotUrl(id: string | undefined | null, enabled: boolean): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!id || !enabled) {
      setUrl(null);
      return undefined;
    }
    let alive = true;
    let created: string | null = null;
    setUrl(null);
    getScreenshot(id)
      .then((record) => {
        if (!alive || !record?.blob) return;
        created = URL.createObjectURL(record.blob);
        setUrl(created);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      if (created) URL.revokeObjectURL(created);
    };
  }, [id, enabled]);
  return url;
}
