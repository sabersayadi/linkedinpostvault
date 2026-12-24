import { describe, expect, it } from 'vitest';
import {
  autoTagsForItem,
  effectiveTags,
  generateAutoTags,
  humanizeHashtag,
  mergeTagLists,
  normalizeTag,
  tagEntries,
  termToRegExp,
  titleCase,
} from '../../src/lib/tags';
import { makeItem } from './helpers';

describe('normalizeTag', () => {
  it('strips leading hashes, trims and collapses whitespace', () => {
    expect(normalizeTag('  ##cold   email ')).toBe('cold email');
    expect(normalizeTag('#Pricing')).toBe('Pricing');
  });

  it('caps the length at 32 characters', () => {
    expect(normalizeTag('a'.repeat(60))).toHaveLength(32);
  });
});

describe('termToRegExp', () => {
  it('matches whole words only and tolerates a plural suffix', () => {
    const re = termToRegExp('roadmap');
    expect(re.test('A clear roadmap helps')).toBe(true);
    re.lastIndex = 0;
    expect('roadmaps matter'.match(re)?.[0].toLowerCase()).toBe('roadmaps');
    re.lastIndex = 0;
    expect(re.test('roadmapping')).toBe(false);
  });

  it('supports wildcard stems', () => {
    const re = termToRegExp('founder*');
    expect('founders and founders-in-residence').toMatch(re);
  });

  it('matches multi-word terms with flexible whitespace and hyphenation', () => {
    const re = termToRegExp('product discovery');
    expect('product  discovery').toMatch(re);
    expect('product-discovery').toMatch(re);
  });

  it('does not match short terms inside other words', () => {
    const re = termToRegExp('ai');
    expect('The rain in Spain').not.toMatch(re);
    expect('Applied AI in sales').toMatch(re);
  });
});

describe('hashtag and title helpers', () => {
  it('humanizes camelCase and snake_case hashtags', () => {
    expect(humanizeHashtag('ProductLedGrowth')).toBe('Product Led Growth');
    expect(humanizeHashtag('cold_email')).toBe('Cold Email');
    expect(humanizeHashtag('AIForSales')).toBe('AI For Sales');
  });

  it('keeps known acronym hashtags intact', () => {
    expect(humanizeHashtag('SaaS')).toBe('SaaS');
    expect(humanizeHashtag('DevOps')).toBe('DevOps');
    expect(humanizeHashtag('B2B')).toBe('B2B');
  });

  it('title-cases with known acronyms', () => {
    expect(titleCase('saas pricing for b2b teams')).toBe('SaaS Pricing For B2B Teams');
    expect(titleCase('node.js apis')).toBe('Node.js APIs');
  });
});

describe('generateAutoTags', () => {
  it('returns nothing for empty input', () => {
    expect(generateAutoTags({})).toEqual([]);
    expect(generateAutoTags({ text: '   ' })).toEqual([]);
  });

  it('turns explicit hashtags into the highest-priority tags', () => {
    const tags = generateAutoTags({
      text: 'We shipped a new #ProductLedGrowth playbook today. #Sales enablement matters too. #Extra',
    });
    expect(tags[0]).toMatchObject({ label: 'Product Led Growth', source: 'hashtag' });
    expect(tags[1]).toMatchObject({ label: 'Sales', source: 'hashtag' });
    expect(tags.some((t) => t.label === 'Extra')).toBe(false);
  });

  it('detects LinkedIn-focused topics from the lexicon', () => {
    const tags = generateAutoTags({
      text: 'Most B2B SaaS teams under-price their product. Pricing experiments and churn data should drive packaging decisions, not competitor screenshots.',
    });
    const labels = tags.map((t) => t.label);
    expect(labels).toContain('SaaS');
    expect(labels).toContain('B2B');
    expect(tags.find((t) => t.label === 'SaaS')?.source).toBe('topic');
  });

  it('uses notes and comments as tagging evidence', () => {
    const tags = generateAutoTags({
      text: 'A post about hiring.',
      note: 'Revisit this before our next performance review cycle and promotion calibration.',
    });
    expect(tags.map((t) => t.label)).toContain('Career Growth');
  });

  it('tags screenshot OCR text with the ocr source', () => {
    // A lexicon hit that exists ONLY in OCR is marked with the ocr source.
    const ocrOnly = generateAutoTags({
      text: 'Notes from the workshop.',
      ocrText: 'Kubernetes rollout checklist\nDocker images\nTerraform modules',
    });
    expect(ocrOnly.find((t) => t.label === 'DevOps')).toMatchObject({ source: 'ocr' });
  });

  it('marks a topic as topic (not ocr) when it also appears in the post text', () => {
    const tags = generateAutoTags({
      text: 'Kubernetes is finally boring — and that is the point.',
      ocrText: 'Kubernetes rollout checklist',
    });
    expect(tags.find((t) => t.label === 'DevOps')).toMatchObject({ source: 'topic' });
  });

  it('lifts repeated keyphrases when they recur across text and notes', () => {
    const tags = generateAutoTags({
      text: 'Discovery calls fail when you pitch too early. A good discovery call is 80% listening. Run discovery calls with a scorecard.',
      note: 'Discovery call scorecard to try on Thursday.',
    });
    const labels = tags.map((t) => t.label.toLowerCase());
    expect(labels.some((label) => label.includes('discovery'))).toBe(true);
  });

  it('never exceeds maxTags and keeps scores within 0..1', () => {
    const tags = generateAutoTags(
      {
        text: '#Alpha #Beta #Gamma AI LLMs machine learning SaaS B2B marketing sales startups venture capital fundraising leadership hiring productivity remote work.',
        note: 'Kubernetes docker terraform kubernetes docker.',
        ocrText: 'Product discovery roadmap experimentation churn retention onboarding activation',
      },
      5,
    );
    expect(tags.length).toBeLessThanOrEqual(5);
    for (const tag of tags) {
      expect(tag.score).toBeGreaterThan(0);
      expect(tag.score).toBeLessThanOrEqual(1);
    }
  });

  it('is deterministic for identical input', () => {
    const input = { text: 'Product-led growth beats paid acquisition for B2B SaaS. #PLG', note: 'Try this with the onboarding squad.' };
    expect(generateAutoTags(input)).toEqual(generateAutoTags(input));
  });
});

describe('effectiveTags / tagEntries / mergeTagLists', () => {
  const base = {
    manualTags: ['Pricing', 'My Tag'],
    autoTags: [
      { label: 'pricing', score: 0.9, source: 'topic' as const },
      { label: 'SaaS', score: 0.8, source: 'topic' as const },
      { label: 'Hidden', score: 0.7, source: 'keyword' as const },
    ],
    aiTags: [{ label: 'SaaS', score: 0.9, source: 'ai' as const }, { label: 'AI Insight', score: 0.8, source: 'ai' as const }],
    dismissedTags: ['hidden'],
  };

  it('prefers manual labels, dedupes case-insensitively and removes dismissed tags', () => {
    expect(effectiveTags(base)).toEqual(['Pricing', 'My Tag', 'SaaS', 'AI Insight']);
  });

  it('keeps provenance for each visible tag', () => {
    expect(tagEntries(base)).toEqual([
      { label: 'Pricing', source: 'manual' },
      { label: 'My Tag', source: 'manual' },
      { label: 'SaaS', source: 'topic' },
      { label: 'AI Insight', source: 'ai' },
    ]);
  });

  it('merges lists in order without duplicates', () => {
    expect(mergeTagLists([{ label: 'B' }, { label: 'A' }], [{ label: 'a' }, { label: 'C' }])).toEqual(['B', 'A', 'C']);
  });

  it('mirrors the same tags for a full item', () => {
    const item = makeItem({ text: 'Hiring great product managers is hard. #Hiring' });
    expect(autoTagsForItem(item)).toEqual(item.autoTags);
    expect(effectiveTags(item).length).toBeGreaterThan(0);
  });
});
