import { describe, expect, it } from 'vitest';
import {
  applyAuthorProfileToItem,
  canonicalProfileKey,
  extractAuthorProfileFromHtml,
  isPersonProfileUrl,
  mergeAuthorProfileData,
} from '../../src/lib/author-profile';
import type { Author } from '../../src/lib/types';

describe('author profile keys', () => {
  it('canonicalizes profile URLs and recognizes personal profiles only', () => {
    expect(canonicalProfileKey('https://www.linkedin.com/in/JudyNam/?trk=abc#top')).toBe('https://www.linkedin.com/in/judynam');
    expect(isPersonProfileUrl('https://www.linkedin.com/in/judynam/')).toBe(true);
    expect(isPersonProfileUrl('https://www.linkedin.com/company/linkedin/')).toBe(false);
    expect(isPersonProfileUrl('https://www.linkedin.com/in/judynam/overlay/contact-info/')).toBe(false);
    expect(isPersonProfileUrl(undefined)).toBe(false);
  });
});

describe('extractAuthorProfileFromHtml', () => {
  const html = `
    <html><head><title>Judy Nam | LinkedIn</title></head><body>
    <main>
      <section>
        <div>
          <p>Judy Nam</p>
          <p>VP of Marketing, Small Business @ LinkedIn</p>
          <h2>Judy Nam</h2>
          <p>· 2nd</p>
          <p>VP of Marketing, Small Business @ LinkedIn</p>
          <p>LinkedIn</p>
          <p>San Francisco Bay Area</p>
          <p>·</p>
          <a href="https://www.linkedin.com/in/judynam/overlay/contact-info/">
            <p>Contact info</p>
          </a>
        </div>
        <img src="https://media.licdn.com/dms/image/v2/C4E03AQEqjJL6vChMxw/profile-displayphoto-shrink_100_100/profile-displayphoto-shrink_100_100/0/1639490210174?e=1799884800&amp;v=beta&amp;t=abc" />
      </section>
    </main>
    </body></html>`;

  it('extracts the full headline, country, and avatar URL from server-rendered profile HTML', () => {
    const parsed = extractAuthorProfileFromHtml(html);
    expect(parsed.name).toBe('Judy Nam');
    expect(parsed.headline).toBe('VP of Marketing, Small Business @ LinkedIn');
    expect(parsed.location).toBe('San Francisco Bay Area');
    expect(parsed.country).toBe('US');
    expect(parsed.avatarUrl).toContain('profile-displayphoto-shrink_100_100');
    expect(parsed.avatarUrl).toContain('&v=beta');
  });

  it('returns an empty object for missing HTML', () => {
    expect(extractAuthorProfileFromHtml('')).toEqual({});
    expect(extractAuthorProfileFromHtml(undefined)).toEqual({});
  });
});

describe('mergeAuthorProfileData and applyAuthorProfileToItem', () => {
  it('keeps known fields when an incoming lookup only has some fields', () => {
    const merged = mergeAuthorProfileData(
      { headline: 'Old headline', country: 'US', avatarDataUrl: 'data:image/jpeg;base64,AAA=' },
      { headline: 'New full headline', avatarDataUrl: undefined },
    );
    expect(merged).toEqual({
      headline: 'New full headline',
      country: 'US',
      avatarDataUrl: 'data:image/jpeg;base64,AAA=',
    });
  });

  it('updates matching author fields without erasing existing values', () => {
    const author: Author = {
      name: 'Judy Nam',
      headline: 'Short feed headline',
      profileUrl: 'https://www.linkedin.com/in/judynam/',
    };
    const item = { id: '1', author };
    const updated = applyAuthorProfileToItem(item, {
      headline: 'VP of Marketing, Small Business @ LinkedIn',
      country: 'US',
      avatarDataUrl: 'data:image/jpeg;base64,BBB=',
    });
    expect(updated?.author).toEqual({
      name: 'Judy Nam',
      headline: 'VP of Marketing, Small Business @ LinkedIn',
      profileUrl: 'https://www.linkedin.com/in/judynam/',
      country: 'US',
      avatarDataUrl: 'data:image/jpeg;base64,BBB=',
    });
    expect(applyAuthorProfileToItem(updated!, { headline: updated!.author.headline })).toBeNull();
  });
});
