import { DEFAULT_SETTINGS, type Settings } from './types';

const KEY = 'postvault.settings';

export async function getSettings(): Promise<Settings> {
  try {
    const stored = await chrome.storage.local.get(KEY);
    const value = stored?.[KEY] as Partial<Settings> | undefined;
    return { ...DEFAULT_SETTINGS, ...(value ?? {}) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const current = await getSettings();
  const next: Settings = { ...current, ...patch };
  await chrome.storage.local.set({ [KEY]: next });
  return next;
}

/** Origin match pattern for a user-supplied API base URL, e.g. https://api.openai.com/v1 -> https://api.openai.com/* */
export function originPatternForUrl(baseUrl: string): string | null {
  try {
    const url = new URL(baseUrl);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return `${url.origin}/*`;
  } catch {
    return null;
  }
}

export function isValidAiConfig(settings: Settings): boolean {
  return Boolean(settings.aiEnabled && settings.aiApiKey.trim() && settings.aiModel.trim() && originPatternForUrl(settings.aiBaseUrl));
}
