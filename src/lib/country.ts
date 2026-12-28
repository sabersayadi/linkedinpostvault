/**
 * Author country → flag emoji helpers and LinkedIn profile location mapping.
 *
 * Pure functions only; no network calls or LinkedIn DOM selectors.
 */

const COUNTRY_TO_ISO: Record<string, string> = {
  'united states': 'US', 'usa': 'US', 'u.s.': 'US', 'u.s.a.': 'US',
  'united kingdom': 'GB', 'uk': 'GB', 'great britain': 'GB', 'england': 'GB', 'scotland': 'GB',
  'canada': 'CA',
  'germany': 'DE', 'deutschland': 'DE',
  'france': 'FR',
  'switzerland': 'CH', 'schweiz': 'CH', 'suisse': 'CH',
  'netherlands': 'NL', 'the netherlands': 'NL',
  'spain': 'ES', 'españa': 'ES',
  'italy': 'IT', 'italia': 'IT',
  'sweden': 'SE',
  'norway': 'NO',
  'denmark': 'DK',
  'finland': 'FI',
  'ireland': 'IE',
  'belgium': 'BE',
  'austria': 'AT',
  'portugal': 'PT',
  'poland': 'PL',
  'czechia': 'CZ', 'czech republic': 'CZ',
  'australia': 'AU',
  'new zealand': 'NZ',
  'india': 'IN',
  'singapore': 'SG',
  'japan': 'JP',
  'south korea': 'KR', 'korea': 'KR',
  'china': 'CN',
  'taiwan': 'TW',
  'hong kong': 'HK',
  'israel': 'IL',
  'united arab emirates': 'AE', 'uae': 'AE',
  'saudi arabia': 'SA',
  'brazil': 'BR',
  'mexico': 'MX',
  'argentina': 'AR',
  'colombia': 'CO',
  'chile': 'CL',
  'south africa': 'ZA',
  'nigeria': 'NG',
  'egypt': 'EG',
  'kenya': 'KE',
  'turkey': 'TR', 'türkiye': 'TR',
  'greece': 'GR',
  'romania': 'RO',
  'hungary': 'HU',
  'ukraine': 'UA',
  'estonia': 'EE',
  'luxembourg': 'LU',
  'malaysia': 'MY',
  'indonesia': 'ID',
  'philippines': 'PH',
  'vietnam': 'VN',
  'thailand': 'TH',
  'pakistan': 'PK',
};

const US_STATES = new Set([
  'alabama', 'alaska', 'arizona', 'arkansas', 'california', 'colorado', 'connecticut',
  'delaware', 'florida', 'georgia', 'hawaii', 'idaho', 'illinois', 'indiana', 'iowa',
  'kansas', 'kentucky', 'louisiana', 'maine', 'maryland', 'massachusetts', 'michigan',
  'minnesota', 'mississippi', 'missouri', 'montana', 'nebraska', 'nevada', 'new hampshire',
  'new jersey', 'new mexico', 'new york', 'north carolina', 'north dakota', 'ohio',
  'oklahoma', 'oregon', 'pennsylvania', 'rhode island', 'south carolina', 'south dakota',
  'tennessee', 'texas', 'utah', 'vermont', 'virginia', 'washington', 'west virginia',
  'wisconsin', 'wyoming', 'district of columbia',
]);

const CITY_OR_METRO_TO_ISO: Array<[RegExp, string]> = [
  [/\b(?:los angeles|san francisco|bay area|silicon valley|new york city|manhattan|brooklyn|seattle|boston|chicago|austin|miami|denver|atlanta|dallas|houston|san diego|phoenix|philadelphia|washington dc|washington, d\.c\.|detroit|minneapolis|portland|san jose|palo alto|mountain view)\b/i, 'US'],
  [/\b(?:zurich|zürich|geneva|genève|basel|bern|lausanne|zug|winterthur)\b/i, 'CH'],
  [/\b(?:greater london|manchester|birmingham|edinburgh|bristol|oxford|cambridge, england)\b/i, 'GB'],
  [/\b(?:paris|lyon|marseille|toulouse|nice|bordeaux)\b/i, 'FR'],
  [/\b(?:berlin|munich|münchen|hamburg|frankfurt|cologne|köln|stuttgart|düsseldorf)\b/i, 'DE'],
  [/\b(?:amsterdam|rotterdam|utrecht|eindhoven|the hague)\b/i, 'NL'],
  [/\b(?:toronto|vancouver|montreal|montréal|ottawa|calgary|waterloo)\b/i, 'CA'],
  [/\b(?:sydney|melbourne|brisbane|perth|adelaide)\b/i, 'AU'],
  [/\b(?:tokyo|osaka|kyoto|yokohama)\b/i, 'JP'],
  [/\b(?:dubai|abu dhabi)\b/i, 'AE'],
  [/\b(?:tel aviv|jerusalem|haifa)\b/i, 'IL'],
  [/\b(?:bangalore|bengaluru|mumbai|new delhi|delhi|hyderabad|pune|chennai)\b/i, 'IN'],
  [/\b(?:stockholm|gothenburg|malmö)\b/i, 'SE'],
  [/\b(?:copenhagen|aarhus)\b/i, 'DK'],
  [/\b(?:oslo|bergen)\b/i, 'NO'],
  [/\b(?:helsinki|espoo)\b/i, 'FI'],
  [/\b(?:dublin|cork)\b/i, 'IE'],
  [/\b(?:madrid|barcelona|valencia|seville)\b/i, 'ES'],
  [/\b(?:milan|milano|rome|roma|turin|florence)\b/i, 'IT'],
  [/\b(?:vienna|wien|graz)\b/i, 'AT'],
  [/\b(?:brussels|antwerp|ghent)\b/i, 'BE'],
  [/\b(?:lisbon|lisboa|porto)\b/i, 'PT'],
  [/\b(?:warsaw|kraków|krakow|wrocław)\b/i, 'PL'],
  [/\b(?:prague|praha|brno)\b/i, 'CZ'],
  [/\b(?:seoul|busan)\b/i, 'KR'],
  [/\b(?:são paulo|sao paulo|rio de janeiro)\b/i, 'BR'],
  [/\b(?:mexico city|ciudad de méxico)\b/i, 'MX'],
  [/\b(?:istanbul|ankara)\b/i, 'TR'],
];

/** Convert an ISO-2 country code (e.g. "CH") to its regional-indicator flag emoji ("🇨🇭"). */
export function isoToFlag(iso: string | undefined): string {
  const code = (iso ?? '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return '';
  return String.fromCodePoint(0x1f1e6 + (code.charCodeAt(0) - 65), 0x1f1e6 + (code.charCodeAt(1) - 65));
}

/**
 * Resolve a LinkedIn location string (country, "City, Country", US state, or
 * major metro area like "Los Angeles Metropolitan Area") to an ISO-2 country code.
 * Returns '' when unknown or ambiguous.
 */
export function countryCodeFromLocation(location: string | undefined): string {
  const raw = (location ?? '').trim();
  if (!raw) return '';
  const lower = raw.toLowerCase();
  if (COUNTRY_TO_ISO[lower]) return COUNTRY_TO_ISO[lower];
  if (/^[A-Za-z]{2}$/.test(raw)) return raw.toUpperCase();

  // Check comma-separated segments from right to left (country / state usually comes last).
  const parts = lower.split(',').map((p) => p.trim()).filter(Boolean);
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    const part = parts[i];
    if (COUNTRY_TO_ISO[part]) return COUNTRY_TO_ISO[part];
    if (US_STATES.has(part)) return 'US';
  }

  // Strip "Greater ... Area" / "... Metropolitan Area" / "... Area" and check known cities/metros.
  for (const [pattern, iso] of CITY_OR_METRO_TO_ISO) {
    if (pattern.test(raw)) return iso;
  }
  return '';
}

/** Convert a country name, ISO-2 code, or LinkedIn location string to a flag emoji, or ''. */
export function countryToFlag(countryOrLocation: string | undefined): string {
  return isoToFlag(countryCodeFromLocation(countryOrLocation));
}

/**
 * Extract a country name or ISO-2 code from LinkedIn profile HTML / JSON-LD.
 * Returns '' when unknown.
 */
export function extractCountryFromProfileHtml(html: string | undefined): string {
  if (!html) return '';
  const jsonLd = html.match(/"addressCountry"\s*:\s*"([A-Za-z][A-Za-z\s.-]{1,40})"/);
  if (jsonLd && countryToFlag(jsonLd[1])) return jsonLd[1].trim();
  const geoCountry = html.match(/"geoCountryName"\s*:\s*"([^"]{2,48})"/);
  if (geoCountry && countryToFlag(geoCountry[1])) return geoCountry[1].trim();
  const countryCode = html.match(/"countryCode"\s*:\s*"([a-zA-Z]{2})"/);
  if (countryCode) return countryCode[1].toUpperCase();
  return '';
}
