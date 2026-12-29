/**
 * Local deadline detector for saved LinkedIn post text.
 *
 * Scans post text for registration, application, submission, or RSVP deadlines
 * without calling any external service or modifying the LinkedIn save path.
 */

export interface DetectedDeadline {
  /** Short human-readable label, e.g. "Jan 15, 2027" or "15 Jan". */
  label: string;
  /** Matched snippet from the post text, e.g. "Application deadline: Jan 15, 2027". */
  rawMatch: string;
  /** Parsed local timestamp (end of day) when a date could be parsed, for sorting. */
  timestamp?: number;
}

const MONTHS: Record<string, number> = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};

const MONTH_NAME = '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';

const KEYWORD =
  '(?:(?:application|registration|submission|entry|rsvp|early[- ]bird)\\s+deadline|deadline(?:\\s+(?:is|to\\s+(?:apply|register|submit)))?|apply\\s+by|register\\s+by|submit\\s+by|rsvp\\s+by|(?:(?:registration|applications?|submissions?|entries|rsvp)\\s+)?closes(?:\\s+(?:on|by))?|closing\\s+date|last\\s+day\\s+to\\s+(?:apply|register|submit)|due\\s+(?:by|on))';

const DATE_PATTERNS = [
  // Month DD, YYYY or Month DD (e.g. "January 15, 2027", "Jan 15th")
  new RegExp(`(${KEYWORD})\\s*[:\\-–—]?\\s*(${MONTH_NAME})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?\\b`, 'i'),
  // DD Month YYYY or DD Month (e.g. "15 January 2027", "15 Jan")
  new RegExp(`(${KEYWORD})\\s*[:\\-–—]?\\s*(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_NAME})(?:,?\\s*(\\d{4}))?\\b`, 'i'),
  // ISO YYYY-MM-DD (e.g. "2027-01-15")
  new RegExp(`(${KEYWORD})\\s*[:\\-–—]?\\s*(\\d{4})-(\\d{2})-(\\d{2})\\b`, 'i'),
];

function buildTimestamp(year: number, monthIndex: number, day: number): number | undefined {
  if (monthIndex < 0 || monthIndex > 11 || day < 1 || day > 31) return undefined;
  const d = new Date(year, monthIndex, day, 23, 59, 59, 999);
  if (Number.isNaN(d.getTime()) || d.getMonth() !== monthIndex || d.getDate() !== day) return undefined;
  return d.getTime();
}

function formatDateLabel(monthIndex: number, day: number, year?: number): string {
  const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const m = shortMonths[monthIndex] ?? '';
  return year ? `${m} ${day}, ${year}` : `${m} ${day}`;
}

/**
 * Extract the first recognizable deadline from a saved post's text body.
 * Returns null when no deadline phrase + date is found.
 */
export function extractPostDeadline(text: string | undefined, now = Date.now()): DetectedDeadline | null {
  const source = (text ?? '').trim();
  if (!source) return null;
  const currentYear = new Date(now).getFullYear();

  // Pattern 0: Month DD[, YYYY]
  const m0 = source.match(DATE_PATTERNS[0]);
  if (m0) {
    const monthIndex = MONTHS[m0[2].toLowerCase()];
    const day = Number(m0[3]);
    const explicitYear = m0[4] ? Number(m0[4]) : undefined;
    const year = explicitYear ?? currentYear;
    const ts = buildTimestamp(year, monthIndex, day);
    if (ts !== undefined) {
      return {
        label: formatDateLabel(monthIndex, day, explicitYear),
        rawMatch: m0[0].replace(/\s+/g, ' ').trim(),
        timestamp: ts,
      };
    }
  }

  // Pattern 1: DD Month [YYYY]
  const m1 = source.match(DATE_PATTERNS[1]);
  if (m1) {
    const day = Number(m1[2]);
    const monthIndex = MONTHS[m1[3].toLowerCase()];
    const explicitYear = m1[4] ? Number(m1[4]) : undefined;
    const year = explicitYear ?? currentYear;
    const ts = buildTimestamp(year, monthIndex, day);
    if (ts !== undefined) {
      return {
        label: formatDateLabel(monthIndex, day, explicitYear),
        rawMatch: m1[0].replace(/\s+/g, ' ').trim(),
        timestamp: ts,
      };
    }
  }

  // Pattern 2: YYYY-MM-DD
  const m2 = source.match(DATE_PATTERNS[2]);
  if (m2) {
    const year = Number(m2[2]);
    const monthIndex = Number(m2[3]) - 1;
    const day = Number(m2[4]);
    const ts = buildTimestamp(year, monthIndex, day);
    if (ts !== undefined) {
      return {
        label: formatDateLabel(monthIndex, day, year),
        rawMatch: m2[0].replace(/\s+/g, ' ').trim(),
        timestamp: ts,
      };
    }
  }

  return null;
}
