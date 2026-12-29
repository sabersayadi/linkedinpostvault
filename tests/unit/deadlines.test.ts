import { describe, expect, it } from 'vitest';
import { extractPostDeadline } from '../../src/lib/deadlines';

const NOW = new Date(2026, 11, 28, 12, 0, 0).getTime();

describe('extractPostDeadline', () => {
  it('detects Month DD, YYYY application deadlines', () => {
    const d = extractPostDeadline('We are hiring! Application deadline: January 15, 2027. Apply now.', NOW);
    expect(d).not.toBeNull();
    expect(d?.label).toBe('Jan 15, 2027');
    expect(d?.timestamp).toBeGreaterThan(NOW);
  });

  it('detects DD Month registration deadlines', () => {
    const d = extractPostDeadline('Register by 20 Feb 2027 to secure your seat.', NOW);
    expect(d).not.toBeNull();
    expect(d?.label).toBe('Feb 20, 2027');
  });

  it('detects ISO YYYY-MM-DD deadlines', () => {
    const d = extractPostDeadline('Submission deadline - 2027-03-01 for all speakers.', NOW);
    expect(d).not.toBeNull();
    expect(d?.label).toBe('Mar 1, 2027');
  });

  it('detects "Registration closes DD Month YYYY" without "on" or "by"', () => {
    const d = extractPostDeadline('⏳ Registration closes 25 January 2027 or when all spots are filled.', NOW);
    expect(d).not.toBeNull();
    expect(d?.label).toBe('Jan 25, 2027');
    expect(d?.rawMatch).toBe('Registration closes 25 January 2027');
  });

  it('returns null when no deadline is present', () => {
    expect(extractPostDeadline('Great thoughts on engineering leadership and product strategy.', NOW)).toBeNull();
    expect(extractPostDeadline('', NOW)).toBeNull();
  });
});
