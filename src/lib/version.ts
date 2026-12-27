/** Version displayed in the extension UI. Chrome reads the built manifest version. */
export function getAppVersion(): string {
  if (typeof chrome !== 'undefined' && chrome.runtime?.getManifest) {
    try {
      return chrome.runtime.getManifest().version;
    } catch {
      // Fall through to the development label when runtime metadata is unavailable.
    }
  }
  return 'dev';
}
