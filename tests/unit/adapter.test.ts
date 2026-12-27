import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  COPY_LINK_MENU_LABEL,
  POST_MENU_SELECTOR,
  logCaptureStepFailure,
  matchLinkedInPermalink,
} from '../../src/linkedin/adapter';
import { buildSavePostPayload } from '../../src/linkedin/save';

describe('LinkedIn adapter isolation (Step 3)', () => {
  it('keeps save.ts free of LinkedIn selectors and adapter imports', () => {
    const saveSource = readFileSync(path.resolve(__dirname, '../../src/linkedin/save.ts'), 'utf8');
    expect(saveSource).not.toContain('./adapter');
    expect(saveSource).not.toContain('Open control menu for post');
    expect(saveSource).not.toContain('expandable-text-box');
    expect(saveSource).not.toContain('querySelector');
  });

  it('accepts partial capture data without requiring URL or author', () => {
    const payload = buildSavePostPayload({ text: '  Useful post text  ' });
    expect(payload.text).toBe('Useful post text');
    expect(payload.sourceUrl).toBe('');
    expect(payload.authorName).toBe('');
    expect(payload.links).toEqual([]);
  });

  it('logs the failing step name without logging post text', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    logCaptureStepFailure('url_lookup_menu', 'timeout');
    expect(warn).toHaveBeenCalledTimes(1);
    const msg = String(warn.mock.calls[0]?.[0] ?? '');
    expect(msg).toContain('url_lookup_menu');
    expect(msg).toContain('timeout');
    warn.mockRestore();
  });

  it('keeps menu selector and copy-link label as named constants', () => {
    expect(POST_MENU_SELECTOR).toContain('Open control menu for post');
    expect(COPY_LINK_MENU_LABEL).toBe('Copy link to post');
  });

  it('validates real LinkedIn post permalinks and rejects company posts pages', () => {
    expect(matchLinkedInPermalink('https://www.linkedin.com/posts/maya_slug-activity-7410000000000000001-AbCd')).toBe(
      'https://www.linkedin.com/posts/maya_slug-activity-7410000000000000001-AbCd/',
    );
    expect(matchLinkedInPermalink('https://www.linkedin.com/feed/update/urn:li:activity:7410000000000000002/')).toBe(
      'https://www.linkedin.com/feed/update/urn:li:activity:7410000000000000002/',
    );
    expect(matchLinkedInPermalink('https://lnkd.in/p/dGzwQma3')).toBe('https://lnkd.in/p/dGzwQma3');
    expect(matchLinkedInPermalink('https://www.linkedin.com/company/acme/posts/')).toBe('');
    expect(matchLinkedInPermalink('https://www.linkedin.com/feed/')).toBe('');
  });
});
