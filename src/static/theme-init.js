/*
 * Applies the mirrored theme before first paint so extension pages do not
 * flash the wrong palette while React and chrome.storage.local load.
 * This classic external script is allowed by the MV3 extension CSP.
 */
try {
  if (localStorage.getItem('postvault.theme') === 'dark') {
    document.documentElement.dataset.theme = 'dark';
    document.documentElement.style.colorScheme = 'dark';
  }
} catch (error) {
  // Storage may be unavailable in restricted contexts; default to light.
}
