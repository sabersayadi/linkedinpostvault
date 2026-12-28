import { describe, expect, it } from 'vitest';
import { countryToFlag, extractCountryFromProfileHtml, isoToFlag } from '../../src/lib/country';

describe('author country flag helpers', () => {
  it('converts ISO-2 codes and country names to flag emojis', () => {
    expect(isoToFlag('CH')).toBe('🇨🇭');
    expect(countryToFlag('Switzerland')).toBe('🇨🇭');
    expect(countryToFlag('Zurich, Switzerland')).toBe('🇨🇭');
    expect(countryToFlag('San Francisco, California, United States')).toBe('🇺🇸');
    expect(countryToFlag('UK')).toBe('🇬🇧');
    expect(countryToFlag('')).toBe('');
    expect(countryToFlag('Atlantis')).toBe('');
  });

  it('maps metro areas and US states to country flags', () => {
    expect(countryToFlag('Los Angeles Metropolitan Area')).toBe('🇺🇸');
    expect(countryToFlag('San Francisco Bay Area')).toBe('🇺🇸');
    expect(countryToFlag('Zurich Metropolitan Area')).toBe('🇨🇭');
    expect(countryToFlag('Greater London')).toBe('🇬🇧');
    expect(countryToFlag('Austin, Texas')).toBe('🇺🇸');
  });

  it('extracts country from LinkedIn profile HTML/JSON-LD', () => {
    expect(extractCountryFromProfileHtml('{"@type":"PostalAddress","addressCountry":"CH"}')).toBe('CH');
    expect(extractCountryFromProfileHtml('{"geoCountryName":"Germany"}')).toBe('Germany');
    expect(extractCountryFromProfileHtml('{"countryCode":"fr"}')).toBe('FR');
    expect(extractCountryFromProfileHtml('<html><body>no country here</body></html>')).toBe('');
  });
});
