import { describe, expect, it } from 'vitest';
import {
  DRIVE_SCOPE,
  buildGoogleDriveAuthUrl,
  extractAccessTokenFromRedirect,
  screenshotFileName,
} from '../../src/lib/gdrive';

describe('Google Drive sync helpers', () => {
  it('builds OAuth URL with prompt=select_account so the user can choose accounts', () => {
    const url = buildGoogleDriveAuthUrl('12345.apps.googleusercontent.com', 'https://abc.chromiumapp.org/');
    const parsed = new URL(url);
    expect(parsed.origin).toBe('https://accounts.google.com');
    expect(parsed.searchParams.get('client_id')).toBe('12345.apps.googleusercontent.com');
    expect(parsed.searchParams.get('redirect_uri')).toBe('https://abc.chromiumapp.org/');
    expect(parsed.searchParams.get('scope')).toBe(DRIVE_SCOPE);
    expect(parsed.searchParams.get('prompt')).toBe('select_account');
    expect(parsed.searchParams.get('response_type')).toBe('token');
  });

  it('extracts access_token from OAuth redirect hash', () => {
    expect(
      extractAccessTokenFromRedirect('https://abc.chromiumapp.org/#access_token=ya29.test_token&token_type=Bearer&expires_in=3600'),
    ).toBe('ya29.test_token');
    expect(extractAccessTokenFromRedirect('https://abc.chromiumapp.org/?error=access_denied')).toBe('');
    expect(extractAccessTokenFromRedirect(undefined)).toBe('');
  });

  it('formats individual screenshot filenames cleanly', () => {
    expect(screenshotFileName('item-1', 'image/jpeg')).toBe('item-1.jpg');
    expect(screenshotFileName('item-2', 'image/png')).toBe('item-2.png');
    expect(screenshotFileName('item-3', 'image/webp')).toBe('item-3.webp');
  });
});
