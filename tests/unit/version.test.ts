import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { getAppVersion } from '../../src/lib/version';

const root = process.cwd();
const packageJson = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as { version: string };
const manifest = JSON.parse(readFileSync(path.join(root, 'src/manifest.json'), 'utf8')) as { version: string };
const packageLock = JSON.parse(readFileSync(path.join(root, 'package-lock.json'), 'utf8')) as {
  version: string;
  packages?: Record<string, { version?: string }>;
};
const changelog = readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');

describe('extension versioning', () => {
  it('keeps package.json and the source manifest in sync', () => {
    expect(packageJson.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(manifest.version).toBe(packageJson.version);
  });

  it('keeps package-lock.json in sync with package.json', () => {
    expect(packageLock.version).toBe(packageJson.version);
    expect(packageLock.packages?.['']?.version).toBe(packageJson.version);
  });

  it('uses a Chrome-compatible numeric manifest version', () => {
    expect(manifest.version).toMatch(/^(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){1,3}$/);
  });

  it('records every released version in the changelog', () => {
    expect(changelog).toContain('## [Unreleased]');
    expect(changelog).toContain(`## [${packageJson.version}]`);
  });

  it('reads the live version from the loaded extension manifest', () => {
    const getManifest = vi.fn(() => ({ version: '9.8.7' }));
    vi.stubGlobal('chrome', { runtime: { getManifest } });
    try {
      expect(getAppVersion()).toBe('9.8.7');
      expect(getManifest).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
