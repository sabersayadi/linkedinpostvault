/**
 * Demo library generator.
 *
 * Builds a small, realistic set of saved LinkedIn posts — including canvas-drawn
 * mock screenshots and their OCR text — so a new user can explore search, tags,
 * tasks and reminders without waiting to collect real posts.
 */

import { saveItemWithScreenshot } from './db';
import { createItem } from './items';
import { autoTagsForItem } from './tags';
import type { SavedItem, ScreenshotRecord } from './types';

type Visual =
  | { kind: 'callout'; title: string; lines: string[]; accent: string; soft: string }
  | { kind: 'bars'; title: string; bars: Array<{ label: string; value: number; display: string; color: string }> };

interface ScreenshotSpec {
  name: string;
  headline: string;
  meta: string;
  paragraphs: string[];
  visual?: Visual;
  avatar: [string, string];
}

const W = 1080;
const PARAGRAPH_FONT = '500 27px "Manrope Variable", "DejaVu Sans", Arial, sans-serif';
const LINE_HEIGHT = 42;

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

interface LayoutLine {
  text: string;
  y: number;
  isLastOfParagraph: boolean;
}

function layoutBody(ctx: CanvasRenderingContext2D, paragraphs: string[], startY: number, maxWidth: number): { lines: LayoutLine[]; endY: number } {
  ctx.font = PARAGRAPH_FONT;
  const lines: LayoutLine[] = [];
  let y = startY;
  for (const paragraph of paragraphs) {
    const wrapped = wrapText(ctx, paragraph, maxWidth);
    wrapped.forEach((text, index) => {
      const isLastOfParagraph = index === wrapped.length - 1;
      lines.push({ text, y, isLastOfParagraph });
      y += LINE_HEIGHT;
    });
    y += 18;
  }
  return { lines, endY: y - 18 + LINE_HEIGHT };
}

function layoutVisual(ctx: CanvasRenderingContext2D, visual: Visual, startY: number, innerWidth: number): { height: number; rows: Array<{ text: string; y: number; bold?: boolean }> } {
  const rows: Array<{ text: string; y: number; bold?: boolean }> = [];
  if (visual.kind === 'callout') {
    ctx.font = '800 25px "Manrope Variable", "DejaVu Sans", Arial, sans-serif';
    let y = startY + 26 + 26;
    rows.push({ text: visual.title, y, bold: true });
    y += 24;
    ctx.font = '600 24px "Manrope Variable", "DejaVu Sans", Arial, sans-serif';
    for (const line of visual.lines) {
      const wrapped = wrapText(ctx, line, innerWidth - 56);
      wrapped.forEach((text) => {
        y += 38;
        rows.push({ text, y });
      });
      y += 10;
    }
    const height = y - startY + 18;
    // Re-base rows relative to startY (caller adds startY).
    return { height, rows: rows.map((row) => ({ ...row, y: row.y - startY })) };
  }
  ctx.font = '800 25px "Manrope Variable", "DejaVu Sans", Arial, sans-serif';
  const titleH = 58;
  const rowH = 56;
  const height = titleH + visual.bars.length * rowH + 22;
  return { height, rows: [] };
}

async function drawMockScreenshot(spec: ScreenshotSpec): Promise<{ blob: Blob; width: number; height: number; ocrText: string }> {
  const measure = document.createElement('canvas').getContext('2d');
  if (!measure) throw new Error('Canvas is unavailable.');
  const PAD = 26;
  const CARD_X = PAD;
  const CARD_W = W - PAD * 2;
  const INNER_PAD = 40;
  const INNER_X = CARD_X + INNER_PAD;
  const INNER_W = CARD_W - INNER_PAD * 2;
  const CARD_TOP = PAD;
  const HEADER_TOP = CARD_TOP + 38;
  const BODY_START = HEADER_TOP + 78 + 46;

  const body = layoutBody(measure, spec.paragraphs, BODY_START, INNER_W);
  let y = body.endY + 14;
  let visualLayout: { height: number; rows: Array<{ text: string; y: number; bold?: boolean }> } | null = null;
  if (spec.visual) {
    visualLayout = layoutVisual(measure, spec.visual, y, INNER_W);
    y += visualLayout.height + 2;
  }
  const dividerY = y + 16;
  const footerY = dividerY + 42;
  const height = Math.ceil(footerY + 38 + PAD);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable.');

  // Backdrop and card.
  ctx.fillStyle = '#f1efe9';
  ctx.fillRect(0, 0, W, height);
  ctx.save();
  ctx.shadowColor = 'rgba(23, 25, 31, 0.16)';
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, CARD_X, CARD_TOP, CARD_W, height - PAD * 2, 26);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = '#e6e1d7';
  ctx.lineWidth = 1.5;
  roundRect(ctx, CARD_X, CARD_TOP, CARD_W, height - PAD * 2, 26);
  ctx.stroke();

  // Avatar.
  const avatarSize = 78;
  const avatarGradient = ctx.createLinearGradient(INNER_X, HEADER_TOP, INNER_X + avatarSize, HEADER_TOP + avatarSize);
  avatarGradient.addColorStop(0, spec.avatar[0]);
  avatarGradient.addColorStop(1, spec.avatar[1]);
  ctx.fillStyle = avatarGradient;
  ctx.beginPath();
  ctx.arc(INNER_X + avatarSize / 2, HEADER_TOP + avatarSize / 2, avatarSize / 2, 0, Math.PI * 2);
  ctx.fill();
  const initials = spec.name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 27px "Manrope Variable", "DejaVu Sans", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(initials, INNER_X + avatarSize / 2, HEADER_TOP + avatarSize / 2 + 1);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // Author.
  const textX = INNER_X + avatarSize + 22;
  ctx.fillStyle = '#17191f';
  ctx.font = '800 30px "Manrope Variable", "DejaVu Sans", Arial, sans-serif';
  ctx.fillText(spec.name, textX, HEADER_TOP + 30);
  ctx.fillStyle = '#5d6370';
  ctx.font = '500 21px "Manrope Variable", "DejaVu Sans", Arial, sans-serif';
  ctx.fillText(wrapText(ctx, spec.headline, INNER_W - avatarSize - 62)[0], textX, HEADER_TOP + 60);
  ctx.fillStyle = '#8b8f9a';
  ctx.font = '500 19px "Manrope Variable", "DejaVu Sans", Arial, sans-serif';
  ctx.fillText(spec.meta, textX, HEADER_TOP + 86);

  // Three-dot menu.
  ctx.fillStyle = '#8b8f9a';
  for (let i = 0; i < 3; i += 1) {
    ctx.beginPath();
    ctx.arc(INNER_X + INNER_W - 10 - i * 16, HEADER_TOP + 18, 3.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Body text.
  ctx.font = PARAGRAPH_FONT;
  ctx.fillStyle = '#1f2328';
  for (const line of body.lines) {
    ctx.fillText(line.text, INNER_X, line.y);
  }

  // Visual.
  if (spec.visual && visualLayout) {
    const vTop = body.endY + 14;
    if (spec.visual.kind === 'callout') {
      ctx.fillStyle = spec.visual.soft;
      roundRect(ctx, INNER_X, vTop, INNER_W, visualLayout.height, 20);
      ctx.fill();
      ctx.fillStyle = spec.visual.accent;
      roundRect(ctx, INNER_X, vTop, 8, visualLayout.height, 4);
      ctx.fill();
      for (const row of visualLayout.rows) {
        ctx.font = row.bold
          ? '800 25px "Manrope Variable", "DejaVu Sans", Arial, sans-serif'
          : '600 24px "Manrope Variable", "DejaVu Sans", Arial, sans-serif';
        ctx.fillStyle = row.bold ? spec.visual.accent : '#252a33';
        ctx.fillText(row.text, INNER_X + 34, vTop + row.y);
      }
    } else if (spec.visual.kind === 'bars') {
      ctx.fillStyle = '#faf8f3';
      roundRect(ctx, INNER_X, vTop, INNER_W, visualLayout.height, 20);
      ctx.fill();
      ctx.strokeStyle = '#e9e4d9';
      ctx.lineWidth = 1.5;
      roundRect(ctx, INNER_X, vTop, INNER_W, visualLayout.height, 20);
      ctx.stroke();
      ctx.fillStyle = '#17191f';
      ctx.font = '800 25px "Manrope Variable", "DejaVu Sans", Arial, sans-serif';
      ctx.fillText(spec.visual.title, INNER_X + 28, vTop + 40);
      const max = Math.max(...spec.visual.bars.map((bar) => bar.value), 1);
      let rowY = vTop + 58;
      for (const bar of spec.visual.bars) {
        ctx.fillStyle = '#3a3f4b';
        ctx.font = '600 22px "Manrope Variable", "DejaVu Sans", Arial, sans-serif';
        ctx.fillText(bar.label, INNER_X + 28, rowY + 34);
        const trackX = INNER_X + 270;
        const trackW = INNER_W - 270 - 140;
        ctx.fillStyle = '#ece8df';
        roundRect(ctx, trackX, rowY + 15, trackW, 22, 11);
        ctx.fill();
        ctx.fillStyle = bar.color;
        roundRect(ctx, trackX, rowY + 15, Math.max(26, (trackW * bar.value) / max), 22, 11);
        ctx.fill();
        ctx.fillStyle = '#17191f';
        ctx.font = '800 22px "Manrope Variable", "DejaVu Sans", Arial, sans-serif';
        ctx.fillText(bar.display, INNER_X + INNER_W - 112, rowY + 34);
        rowY += 56;
      }
    }
  }

  // Divider and footer.
  ctx.strokeStyle = '#e9e4d9';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(INNER_X, dividerY);
  ctx.lineTo(INNER_X + INNER_W, dividerY);
  ctx.stroke();

  // Reaction bubbles.
  const bubbleColors = ['#3f56f5', '#e8a33d', '#0f9d75'];
  bubbleColors.forEach((color, index) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(INNER_X + 14 + index * 21, footerY - 7, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  });
  ctx.fillStyle = '#6b707c';
  ctx.font = '600 21px "Manrope Variable", "DejaVu Sans", Arial, sans-serif';
  ctx.fillText('Maya and 247 others reacted  ·  41 comments  ·  12 reposts', INNER_X + 86, footerY);
  ctx.fillStyle = '#0a66c2';
  ctx.font = '700 21px "Manrope Variable", "DejaVu Sans", Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('Saved with PostVault', INNER_X + INNER_W, footerY);
  ctx.textAlign = 'left';

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => (result ? resolve(result) : reject(new Error('Could not encode demo screenshot.'))), 'image/jpeg', 0.9);
  });

  const ocrLines: string[] = [spec.name, spec.headline, ...spec.paragraphs];
  if (spec.visual?.kind === 'callout') ocrLines.push(spec.visual.title, ...spec.visual.lines);
  if (spec.visual?.kind === 'bars') {
    ocrLines.push(spec.visual.title);
    for (const bar of spec.visual.bars) ocrLines.push(`${bar.label} ${bar.display}`);
  }
  ocrLines.push('Maya and 247 others reacted · 41 comments · 12 reposts');
  return { blob, width: W, height, ocrText: ocrLines.join('\n') };
}

interface DemoSpec {
  key: string;
  kind: 'post' | 'article';
  author: { name: string; headline: string };
  url: string;
  paragraphs: string[];
  pageTitle?: string;
  description?: string;
  note: string;
  comment: string;
  manualTags: string[];
  task?: { title: string; dueInDays?: number | null; done?: boolean; completedDaysAgo?: number };
  reminder?: { at: number; notifiedAt?: number };
  savedDaysAgo: number;
  screenshot?: ScreenshotSpec;
  ocrConfidence?: number;
}

async function demoSpecs(now: number): Promise<DemoSpec[]> {
  const at9 = (offsetDays: number, base = now): number => {
    const d = new Date(base);
    d.setDate(d.getDate() + offsetDays);
    d.setHours(9, 0, 0, 0);
    return d.getTime();
  };
  const at14 = (offsetDays: number): number => {
    const d = new Date(now);
    d.setDate(d.getDate() + offsetDays);
    d.setHours(14, 0, 0, 0);
    return d.getTime();
  };
  const yesterday9 = (() => {
    const d = new Date(now);
    d.setDate(d.getDate() - 1);
    d.setHours(9, 0, 0, 0);
    return d.getTime();
  })();
  const pulse = 'https://www.linkedin.com/pulse/churn-interview-playbook-tomas-silva';

  return [
    {
      key: 'maya',
      kind: 'post',
      author: { name: 'Maya Chen', headline: 'Head of Product · Northstar Labs' },
      url: 'https://www.linkedin.com/feed/update/urn:li:activity:7291001001001000001/',
      savedDaysAgo: 0,
      paragraphs: [
        'Product discovery isn’t a phase. It’s a habit.',
        'We interviewed 40 churned customers last quarter and heard the same thing again and again: teams ask customers what they want, instead of asking what they were trying to do.',
        'Three questions that changed how we build:',
      ],
      note: 'Steal the 3-question framework for our onboarding revamp. Question 2 is the one we always skip.',
      comment: 'Would love to see how this maps to renewal conversations — the “almost stopped you” answer is gold for CS too.',
      manualTags: ['Onboarding', 'Q1 research'],
      task: { title: 'Draft discovery interview guide', dueInDays: 2 },
      reminder: { at: at9(1) },
      screenshot: {
        name: 'Maya Chen',
        headline: 'Head of Product · Northstar Labs',
        meta: '2d · Edited',
        avatar: ['#4338ca', '#8b5cf6'],
        paragraphs: [
          'Product discovery isn’t a phase. It’s a habit.',
          'We interviewed 40 churned customers last quarter and heard the same thing again and again: teams ask customers what they want, instead of asking what they were trying to do.',
          'Three questions that changed how we build:',
        ],
        visual: {
          kind: 'callout',
          title: 'Ask on your next five calls',
          lines: [
            '1. What were you doing before you went looking for a tool like ours?',
            '2. What almost stopped you from choosing us?',
            '3. What would have to be true for you to recommend us to a peer?',
          ],
          accent: '#3f56f5',
          soft: '#eef0ff',
        },
      },
      ocrConfidence: 94,
    },
    {
      key: 'daniel',
      kind: 'post',
      author: { name: 'Daniel Okafor', headline: 'Enterprise Account Executive · Pipeline Coach' },
      url: 'https://www.linkedin.com/feed/update/urn:li:activity:7291001001001000002/',
      savedDaysAgo: 1,
      paragraphs: [
        'The cold email that booked 14 meetings in 3 weeks:',
        'Subject: quick question about your Q3 onboarding',
        'Hi Sarah — noticed your team doubled the SDR headcount this quarter. Usually that means ramp time becomes the bottleneck. We helped Vanta cut ramp from 11 weeks to 6. Worth a 15-minute look at how?',
        'P.S. If timing is off, just reply “later” and I’ll follow up in Q4.',
        'Why it worked: one specific observation, one proof point, one tiny ask, and an easy out.',
      ],
      note: 'Structure = observation + proof + tiny ask + easy out. Rewrite sequence 2 with this.',
      comment: '',
      manualTags: ['Outbound', 'Sequences'],
      task: { title: 'Rewrite outbound sequence with this structure', dueInDays: 4 },
      reminder: { at: at9(3) },
      screenshot: {
        name: 'Daniel Okafor',
        headline: 'Enterprise Account Executive · Pipeline Coach',
        meta: '1d',
        avatar: ['#b45309', '#f59e0b'],
        paragraphs: [
          'The cold email that booked 14 meetings in 3 weeks:',
          'Subject: quick question about your Q3 onboarding',
          'Hi Sarah — noticed your team doubled the SDR headcount this quarter. Usually that means ramp time becomes the bottleneck. We helped Vanta cut ramp from 11 weeks to 6. Worth a 15-minute look at how?',
          'P.S. If timing is off, just reply “later” and I’ll follow up in Q4.',
        ],
        visual: {
          kind: 'callout',
          title: 'The 4-part formula',
          lines: ['Observation → Proof → Tiny ask → Easy out', 'One specific detail beats three generic compliments.'],
          accent: '#a85208',
          soft: '#fdf0d5',
        },
      },
      ocrConfidence: 91,
    },
    {
      key: 'priya',
      kind: 'post',
      author: { name: 'Priya Raman', headline: 'Staff Engineer · Platform @ Cloudline' },
      url: 'https://www.linkedin.com/feed/update/urn:li:activity:7291001001001000003/',
      savedDaysAgo: 3,
      paragraphs: [
        'We cut p95 API latency by 63% in six weeks. No rewrite. No new database.',
        'Here’s what actually moved the needle:',
        '• Added a request-scoped cache for the 3 hottest endpoints → 41% fewer DB round trips.',
        '• Replaced N+1 queries in the feed serializer with a single batched loader.',
        '• Moved rate-limit checks out of the hot path using a Redis token bucket.',
        '• Stopped logging full response bodies in production.',
        'The boring lesson: measure first. Our top suspect (the ORM) was innocent.',
      ],
      note: 'The N+1 fix applies to our activity feed. Benchmark before/after on staging.',
      comment: 'The “boring lesson” is so true. We spent two weeks blaming Postgres and it was our serializer.',
      manualTags: ['Performance'],
      screenshot: {
        name: 'Priya Raman',
        headline: 'Staff Engineer · Platform @ Cloudline',
        meta: '3d · Edited',
        avatar: ['#0f766e', '#14b8a6'],
        paragraphs: [
          'We cut p95 API latency by 63% in six weeks. No rewrite. No new database.',
          'Here’s what actually moved the needle:',
          '• Request-scoped cache for the 3 hottest endpoints → 41% fewer DB round trips.',
          '• Replaced N+1 queries in the feed serializer with one batched loader.',
          '• Moved rate-limit checks out of the hot path with a Redis token bucket.',
          'The boring lesson: measure first. Our top suspect (the ORM) was innocent.',
        ],
        visual: {
          kind: 'bars',
          title: 'p95 API latency (ms)',
          bars: [
            { label: 'Before', value: 412, display: '412 ms', color: '#9aa0ad' },
            { label: 'After caching', value: 268, display: '268 ms', color: '#6366f1' },
            { label: 'After batching', value: 152, display: '152 ms', color: '#0f9d75' },
          ],
        },
      },
      ocrConfidence: 93,
    },
    {
      key: 'jonas',
      kind: 'post',
      author: { name: 'Jonas Weber', headline: 'Founder · Pricing for B2B SaaS' },
      url: 'https://www.linkedin.com/feed/update/urn:li:activity:7291001001001000004/',
      savedDaysAgo: 5,
      paragraphs: [
        'After 200+ founder interviews, I’m convinced most SaaS pricing pages have the same three problems:',
        '1. Too many plans. Three is plenty; four is a maze.',
        '2. No obvious “best for you” default. Buyers freeze when every plan looks equal.',
        '3. Value metrics nobody tracks internally. If your customer can’t predict next month’s bill, they won’t expand.',
        'Pick one metric your buyer already watches. Price on that. Then make the middle plan the obvious choice.',
      ],
      note: 'Audit our pricing page against these three. The value metric question is the big one.',
      comment: 'Point 2 — we hid our recommended plan to look “neutral”. Conversion went up when we labelled it.',
      manualTags: ['Pricing', 'Q1 research'],
      task: { title: 'Revisit pricing page tiers', dueInDays: 6 },
      screenshot: {
        name: 'Jonas Weber',
        headline: 'Founder · Pricing for B2B SaaS',
        meta: '5d',
        avatar: ['#7c2d12', '#ea580c'],
        paragraphs: [
          'After 200+ founder interviews, I’m convinced most SaaS pricing pages have the same three problems:',
          '1. Too many plans. Three is plenty; four is a maze.',
          '2. No obvious “best for you” default. Buyers freeze when every plan looks equal.',
          '3. Value metrics nobody tracks internally.',
        ],
        visual: {
          kind: 'callout',
          title: 'Fix the page in one afternoon',
          lines: ['Cut to three plans.', 'Label the middle plan “Most popular”.', 'Price on a metric your buyer already tracks.'],
          accent: '#0f766e',
          soft: '#e2f5ec',
        },
      },
      ocrConfidence: 92,
    },
    {
      key: 'sofia',
      kind: 'post',
      author: { name: 'Sofia Marques', headline: 'Design Systems Lead · Meridian' },
      url: 'https://www.linkedin.com/feed/update/urn:li:activity:7291001001001000005/',
      savedDaysAgo: 7,
      paragraphs: [
        'Design systems don’t die from a big rewrite. They die from a thousand exceptions.',
        'Five rules that kept ours alive at 400+ engineers:',
        '1. If a team needs a new variant, they contribute it upstream first.',
        '2. Tokens are the contract — no raw hex values in product code.',
        '3. Every component ships with one page of usage guidance.',
        '4. Deprecations get an owner and a removal date.',
        '5. We review exceptions every two weeks, and close the loopholes they reveal.',
      ],
      note: 'Rules 4 and 5 for our component cleanup sprint.',
      comment: '',
      manualTags: ['Design Systems'],
      screenshot: {
        name: 'Sofia Marques',
        headline: 'Design Systems Lead · Meridian',
        meta: '1w',
        avatar: ['#831843', '#ec4899'],
        paragraphs: [
          'Design systems don’t die from a big rewrite. They die from a thousand exceptions.',
          'Five rules that kept ours alive at 400+ engineers:',
        ],
        visual: {
          kind: 'callout',
          title: 'The five rules',
          lines: [
            '1. Contribute variants upstream first.',
            '2. Tokens are the contract — no raw hex in product code.',
            '3. Every component ships with usage guidance.',
            '4. Deprecations get an owner and a removal date.',
            '5. Review exceptions every two weeks.',
          ],
          accent: '#be185d',
          soft: '#fde8ee',
        },
      },
      ocrConfidence: 95,
    },
    {
      key: 'alex',
      kind: 'post',
      author: { name: 'Alex Rivera', headline: 'Career coach for product managers' },
      url: 'https://www.linkedin.com/feed/update/urn:li:activity:7291001001001000006/',
      savedDaysAgo: 9,
      paragraphs: [
        'I reviewed 300 LinkedIn profiles last quarter. The strongest ones had less in common than you’d think.',
        'They didn’t share a school, a title ladder or a posting cadence. They shared one habit: they wrote about decisions, not achievements.',
        '“Led roadmap for payments” tells me nothing. “Killed our second checkout flow after 6 user tests showed 40% drop-off” tells me how you think.',
        'Decision stories compound. Achievement lists expire.',
      ],
      note: 'Rewrite my three latest posts as decision stories.',
      comment: '',
      manualTags: ['Personal Brand'],
      task: { title: 'Rewrite my last 3 posts as decision stories', done: true, completedDaysAgo: 1 },
      reminder: { at: yesterday9, notifiedAt: yesterday9 + 60_000 },
      screenshot: {
        name: 'Alex Rivera',
        headline: 'Career coach for product managers',
        meta: '1w · Edited',
        avatar: ['#1e3a8a', '#3b82f6'],
        paragraphs: [
          'I reviewed 300 LinkedIn profiles last quarter. The strongest ones had less in common than you’d think.',
          'They shared one habit: they wrote about decisions, not achievements.',
          '“Led roadmap for payments” tells me nothing. “Killed our second checkout flow after 6 user tests showed 40% drop-off” tells me how you think.',
          'Decision stories compound. Achievement lists expire.',
        ],
        visual: {
          kind: 'callout',
          title: 'Decision story template',
          lines: ['The situation → what you chose → what it cost → what changed.', 'Write one this week. Skip the achievement list.'],
          accent: '#1d4ed8',
          soft: '#e7f1fb',
        },
      },
      ocrConfidence: 90,
    },
    {
      key: 'hannah',
      kind: 'post',
      author: { name: 'Hannah Lee', headline: 'Applied Scientist · Retrieval & Ranking' },
      url: 'https://www.linkedin.com/feed/update/urn:li:activity:7291001001001000007/',
      savedDaysAgo: 11,
      paragraphs: [
        'RAG in production: 5 lessons from shipping to 2M queries a day',
        '1. Chunking strategy beats model choice. Start with structure-aware chunks, not fixed 512 tokens.',
        '2. Hybrid search is the default, not an upgrade. BM25 still wins on names and SKUs.',
        '3. Rerank the top 50 → top 8. It’s the cheapest quality win you have.',
        '4. Log retrieval traces. You can’t debug what you didn’t capture.',
        '5. Evaluate on real queries weekly. Your golden set rots fast.',
      ],
      note: 'Share with the ML guild — especially lesson 3 and the hybrid search default.',
      comment: 'Lesson 4 saved us during an incident last month. Retrieval traces are non-negotiable.',
      manualTags: ['RAG', 'ML guild'],
      task: { title: 'Share RAG lessons with ML guild', dueInDays: 5 },
      reminder: { at: at14(2) },
      screenshot: {
        name: 'Hannah Lee',
        headline: 'Applied Scientist · Retrieval & Ranking',
        meta: '2w',
        avatar: ['#4c1d95', '#a855f7'],
        paragraphs: [
          'RAG in production: 5 lessons from shipping to 2M queries a day',
          '1. Chunking strategy beats model choice. Use structure-aware chunks, not fixed 512 tokens.',
          '2. Hybrid search is the default, not an upgrade. BM25 still wins on names and SKUs.',
          '3. Rerank the top 50 → top 8. It’s the cheapest quality win you have.',
          '4. Log retrieval traces. You can’t debug what you didn’t capture.',
          '5. Evaluate on real queries weekly. Your golden set rots fast.',
        ],
        visual: {
          kind: 'callout',
          title: 'The stack that worked',
          lines: ['Structure-aware chunks → BM25 + dense retrieval → cross-encoder rerank → top 8 into the prompt.'],
          accent: '#5b21b6',
          soft: '#f2ebff',
        },
      },
      ocrConfidence: 92,
    },
    {
      key: 'tomas',
      kind: 'article',
      author: { name: 'Tomás Silva', headline: 'Customer Success Lead · Retention' },
      url: pulse,
      savedDaysAgo: 14,
      pageTitle: 'The churn interview playbook: 12 questions that actually get answers',
      description:
        'Most churn interviews are post-mortems with a survey attached. This playbook covers how to run win/loss and churn calls within 14 days of cancellation, who to invite, and the 12 questions that surface the real trigger — from onboarding gaps to champion turnover. Includes a scoring sheet for tracking themes across accounts.',
      paragraphs: [],
      note: 'Use questions 4–7 for the SMB churn review deck.',
      comment: '',
      manualTags: ['Retention'],
      task: { title: 'Pull quotes for QBR churn slide', dueInDays: 9 },
    },
  ];
}

function buildDemoItem(spec: DemoSpec, now: number): SavedItem {
  const savedAt = now - spec.savedDaysAgo * 86_400_000 - 3 * 3_600_000;
  const dueAt = spec.task?.dueInDays != null ? (() => {
    const d = new Date(now);
    d.setDate(d.getDate() + (spec.task?.dueInDays ?? 0));
    d.setHours(17, 0, 0, 0);
    return d.getTime();
  })() : null;
  const item = createItem({
    kind: spec.kind,
    url: spec.url,
    author: spec.author,
    text: spec.kind === 'article' ? (spec.description ?? '') : spec.paragraphs.join('\n\n'),
    pageTitle: spec.pageTitle,
    note: spec.note,
    comment: spec.comment,
    manualTags: spec.manualTags,
    task: spec.task
      ? {
          title: spec.task.title,
          dueAt,
          done: Boolean(spec.task.done),
          completedAt: spec.task.done ? now - (spec.task.completedDaysAgo ?? 1) * 86_400_000 : null,
        }
      : null,
    reminderAt: spec.reminder?.at ?? null,
    isDemo: true,
    savedAt,
  });
  item.createdAt = savedAt;
  item.updatedAt = savedAt;
  item.reminderNotifiedAt = spec.reminder?.notifiedAt ?? null;
  return item;
}

/** Create demo items (with screenshots) in IndexedDB. Returns the number of items created. */
export async function seedDemoData(): Promise<number> {
  const now = Date.now();
  const specs = await demoSpecs(now);
  let count = 0;
  for (const spec of specs) {
    let item = buildDemoItem(spec, now);
    let record: ScreenshotRecord | null = null;
    if (spec.screenshot) {
      const shot = await drawMockScreenshot(spec.screenshot);
      const capturedAt = item.savedAt;
      const info = {
        id: item.id,
        width: shot.width,
        height: shot.height,
        mime: shot.blob.type || 'image/jpeg',
        bytes: shot.blob.size,
        brightness: 0.92,
        palette: [spec.screenshot.avatar[0], '#ffffff', '#f1efe9'],
        capturedAt,
      };
      record = { ...info, blob: shot.blob };
      item = {
        ...item,
        hasScreenshot: true,
        screenshot: info,
        ocr: {
          status: 'done',
          text: normalizeDemoOcrText(shot.ocrText),
          confidence: spec.ocrConfidence ?? 92,
          processedAt: capturedAt + 45_000,
          engine: 'tesseract.js 7 (on-device) · demo',
        },
      };
    } else {
      item = { ...item, hasScreenshot: false, screenshot: undefined, ocr: { status: 'skipped', text: '' } };
    }
    item.autoTags = autoTagsForItem(item);
    await saveItemWithScreenshot(item, record);
    count += 1;
  }
  return count;
}

function normalizeDemoOcrText(text: string): string {
  return text.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').trim().slice(0, 20_000);
}
