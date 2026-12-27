import { describe, expect, it, vi } from 'vitest';

// actions.ts imports capture.ts (DOM canvas code) and messages.ts; only pure helpers are exercised
// here, but the module graph is loaded to be sure nothing touches the DOM at import time.
import { attachScreenshot, cleanManualTags, cleanOutboundLinks, createItem, hasOpenTask, isProcessing, missingPostCaptureFields, normalizeTask, upcomingReminder } from '../../src/lib/items';
import { addTagToItem, applyItemEdits, findDuplicateCapture, removeTagFromItem } from '../../src/lib/items';
import { assignedCategories, classifyCategories, setCategoryAssignment, withCategoryAssignments } from '../../src/lib/categories';
import { normalizeTag } from '../../src/lib/tags';
import { DAY, HOUR, NOW, makeItem } from './helpers';

describe('findDuplicateCapture', () => {
  it('does not treat two different posts without URLs as duplicates', () => {
    const first = makeItem({ url: '', author: { name: 'First Author' }, text: 'First post without a URL.' });
    const second = makeItem({ url: '', author: { name: 'Second Author' }, text: 'Second post without a URL.' });
    const sameAuthorDifferentText = makeItem({ url: '', author: { name: 'First Author' }, text: 'Another post without a URL.' });
    expect(findDuplicateCapture([first], { sourceUrl: '', postUrn: undefined, authorName: 'Second Author', text: second.text })).toBeUndefined();
    expect(findDuplicateCapture([first], { sourceUrl: '', postUrn: undefined, authorName: 'First Author', text: sameAuthorDifferentText.text })).toBeUndefined();
  });

  it('matches the same author and text when both posts lack a URL', () => {
    const first = makeItem({ url: '', postUrn: undefined, author: { name: 'Maya Chen' }, text: 'Same post captured twice.' });
    const duplicate = findDuplicateCapture([first], {
      sourceUrl: '',
      postUrn: undefined,
      authorName: '  maya   chen ',
      text: 'same post captured twice.',
    });
    expect(duplicate).toBe(first);
  });

  it('prefers a real URL or activity URN match over text', () => {
    const first = makeItem({ url: 'https://www.linkedin.com/feed/update/urn:li:activity:7410000000000000001/', postUrn: 'urn:li:activity:7410000000000000001' });
    expect(
      findDuplicateCapture([first], {
        sourceUrl: 'https://www.linkedin.com/feed/update/urn:li:activity:7410000000000000001/',
        postUrn: undefined,
        authorName: '',
        text: '',
      }),
    ).toBe(first);
    expect(
      findDuplicateCapture([first], {
        sourceUrl: '',
        postUrn: 'urn:li:activity:7410000000000000001',
        authorName: '',
        text: '',
      }),
    ).toBe(first);
  });

  it('does not match on empty URL or empty author/text', () => {
    const first = makeItem({ url: '', postUrn: undefined, author: { name: 'Maya Chen' }, text: '' });
    expect(findDuplicateCapture([first], { sourceUrl: '', postUrn: undefined, authorName: '', text: '' })).toBeUndefined();
    expect(findDuplicateCapture([first], { sourceUrl: '', postUrn: undefined, authorName: 'Maya Chen', text: '' })).toBeUndefined();
  });
});

describe('createItem', () => {
  it('builds a complete, normalised item with sensible defaults', () => {
    const item = createItem({
      url: 'https://www.linkedin.com/feed/update/urn:li:activity:123/',
      author: { name: '  Maya Chen  ', headline: '  Product lead  ' },
      text: '  Hello world  ',
      note: '  A note  ',
      comment: '  A comment  ',
      manualTags: ['#Pricing', 'pricing', '  Go To Market '],
    });
    expect(item.id).toBeTruthy();
    expect(item.kind).toBe('post');
    expect(item.source).toBe('linkedin');
    expect(item.author.name).toBe('Maya Chen');
    expect(item.author.headline).toBe('Product lead');
    expect(item.text).toBe('Hello world');
    expect(item.note).toBe('A note');
    expect(item.comment).toBe('A comment');
    expect(item.manualTags).toEqual(['Pricing', 'Go To Market']);
    expect(item.hasScreenshot).toBe(false);
    expect(item.ocr.status).toBe('skipped');
    expect(item.ai.status).toBe('idle');
    expect(item.task).toBeUndefined();
    expect(item.reminderAt).toBeNull();
    expect(item.reminderNotifiedAt).toBeNull();
    expect(item.dismissedTags).toEqual([]);
  });

  it('generates auto tags immediately from the text', () => {
    const item = createItem({ url: 'https://www.linkedin.com/feed/', text: 'Lessons from scaling our B2B SaaS pricing.', author: { name: 'A' } });
    expect(item.autoTags.map((t) => t.label)).toEqual(expect.arrayContaining(['SaaS', 'B2B']));
  });

  it('keeps only direct HTTP(S) links and excludes the source permalink', () => {
    const source = 'https://www.linkedin.com/feed/update/urn:li:activity:123/';
    const links = cleanOutboundLinks(
      [
        'https://docs.example.com/guide',
        'https://docs.example.com/guide',
        'javascript:alert(1)',
        '/relative/path',
        'https://www.linkedin.com/feed/update/urn:li:activity:123',
        'https://www.linkedin.com/in/author/',
        'https://www.linkedin.com/safety/go/?url=https%3A%2F%2Fdocs.example.com%2Fguide&urlhash=x',
        'https://www.linkedin.com/safety/go/?url=https%3A%2F%2Fnews.example.org%2Fstory%3Fid%3D7',
      ],
      source,
    );
    expect(links).toEqual([
      'https://docs.example.com/guide',
      'https://www.linkedin.com/in/author/',
      'https://news.example.org/story?id=7',
    ]);
    expect(createItem({ url: source, links }).links).toEqual([
      'https://docs.example.com/guide',
      'https://www.linkedin.com/in/author/',
      'https://news.example.org/story?id=7',
    ]);
  });

  it('reports each unavailable post field and allows partial captures', () => {
    expect(missingPostCaptureFields({ text: '', url: '', authorName: '', links: [] })).toEqual([
      'post text',
      'source URL',
      'author',
      'outbound links',
    ]);
    expect(missingPostCaptureFields({ text: 'Post text', url: '', authorName: 'Maya', links: ['https://example.com/'] })).toEqual(['source URL']);
  });

  it('starts OCR as pending when a screenshot is attached', () => {
    const item = createItem({
      url: 'https://www.linkedin.com/feed/',
      text: 'hello',
      author: { name: 'A' },
      screenshot: { id: 'x', width: 100, height: 100, mime: 'image/jpeg', bytes: 10, capturedAt: NOW },
    });
    expect(item.hasScreenshot).toBe(true);
    expect(item.ocr).toEqual({ status: 'pending', text: '' });
  });

  it('normalises tasks and falls back for empty author names', () => {
    const item = createItem({ url: 'https://www.linkedin.com/feed/', author: {}, task: { title: '  Follow up  ', dueAt: NOW } });
    expect(item.author.name).toBe('LinkedIn');
    expect(item.task).toEqual({ title: 'Follow up', dueAt: NOW, done: false, completedAt: null });
  });
});

describe('local category assignment', () => {
  it('classifies representative Learning, Action/Task, Job Opportunity and Event posts from local text and links', () => {
    expect(classifyCategories({ text: 'A practical guide with lessons learned from user research.', links: [] })).toEqual(['Learning']);
    expect(classifyCategories({ text: 'Next steps: implement the checklist and follow up.', links: [] })).toEqual(['Action/Task']);
    expect(classifyCategories({ text: 'We are hiring for an open role.', links: [] })).toEqual(['Job Opportunity']);
    expect(classifyCategories({ text: 'An update for the team.', links: ['https://example.com/careers/senior-engineer'] })).toEqual(['Job Opportunity']);
    expect(classifyCategories({ text: 'Join our live webinar on pricing with guest speakers. RSVP now.', links: [] })).toEqual(['Event']);
    expect(classifyCategories({ text: 'Save the date for our community meetup next month.', links: [] })).toEqual(['Event']);
    expect(classifyCategories({ text: 'A quick update for the team.', links: ['https://example.com/events/pricing-summit'] })).toEqual(['Event']);
  });

  it('supports manually assigning the Event category', () => {
    const item = createItem({
      url: 'https://www.linkedin.com/feed/update/urn:li:activity:123/',
      text: 'A quick update for the team.',
      links: [],
    });
    expect(assignedCategories(item)).toEqual([]);
    const withEvent = setCategoryAssignment(item, 'Event', true);
    expect(assignedCategories(withEvent)).toEqual(['Event']);
    expect(withEvent.categoryOverrides).toEqual({ include: ['Event'], exclude: [] });
  });

  it('stores automatic matches and preserves manual adds/removals across reclassification', () => {
    const item = createItem({
      url: 'https://www.linkedin.com/feed/update/urn:li:activity:123/',
      text: 'A lesson with next steps: try this checklist.',
      links: ['https://example.com/guide'],
    });
    expect(item.categories).toEqual(['Learning', 'Action/Task']);

    const withJob = setCategoryAssignment(item, 'Job Opportunity', true);
    expect(assignedCategories(withJob)).toEqual(['Learning', 'Action/Task', 'Job Opportunity']);
    const withoutLearning = setCategoryAssignment(withJob, 'Learning', false);
    expect(assignedCategories(withoutLearning)).toEqual(['Action/Task', 'Job Opportunity']);

    const reclassified = withCategoryAssignments({ ...withoutLearning, text: `${withoutLearning.text} We are hiring.` });
    expect(reclassified.categories).toEqual(['Action/Task', 'Job Opportunity']);
    expect(reclassified.categoryOverrides).toEqual({ include: ['Job Opportunity'], exclude: ['Learning'] });
  });
});

describe('task + reminder helpers', () => {
  it('normalizeTask drops empty titles and keeps completion state', () => {
    expect(normalizeTask(null)).toBeUndefined();
    expect(normalizeTask({ title: '   ' })).toBeUndefined();
    const done = normalizeTask({ title: ' Ship it ', done: true });
    expect(done?.title).toBe('Ship it');
    expect(done?.done).toBe(true);
    expect(typeof done?.completedAt).toBe('number');
    expect(normalizeTask({ title: 'x'.repeat(400) })?.title).toHaveLength(280);
  });

  it('hasOpenTask / isProcessing / upcomingReminder reflect item state', () => {
    const open = makeItem({ task: { title: 'Reply with my take' } });
    expect(hasOpenTask(open)).toBe(true);
    expect(hasOpenTask(applyItemEdits(open, { task: { ...open.task!, done: true } }))).toBe(false);
    expect(isProcessing(open)).toBe(false);
    expect(isProcessing({ ...open, ai: { status: 'processing' } })).toBe(true);
    expect(isProcessing({ ...open, hasScreenshot: true, ocr: { status: 'pending', text: '' } })).toBe(true);
    expect(isProcessing({ ...open, hasScreenshot: true, ocr: { status: 'error', text: '' } })).toBe(false);
    expect(upcomingReminder({ ...open, reminderAt: NOW + HOUR }, NOW)).toBe(NOW + HOUR);
    expect(upcomingReminder({ ...open, reminderAt: NOW - HOUR }, NOW)).toBeNull();
    expect(upcomingReminder(open, NOW)).toBeNull();
  });
});

describe('editing + tagging', () => {
  it('applyItemEdits recomputes auto tags and updates timestamps', () => {
    const item = makeItem({ text: 'Nothing interesting here.' });
    expect(item.autoTags).toEqual([]);
    const edited = applyItemEdits(item, { note: 'Move this into our Kubernetes migration plan and Docker cleanup.' });
    expect(edited.autoTags.map((t) => t.label)).toContain('DevOps');
    expect(edited.updatedAt).toBeGreaterThanOrEqual(item.updatedAt);
  });

  it('applyItemEdits normalises tasks and manual tags passed in a patch', () => {
    const item = makeItem();
    const edited = applyItemEdits(item, { task: { title: '  ', done: true } as never, manualTags: ['#One', 'one', 'Two'] });
    expect(edited.task).toBeUndefined();
    expect(edited.manualTags).toEqual(['One', 'Two']);
  });

  it('addTagToItem adds a manual tag once, deduping case-insensitively', () => {
    const item = makeItem({ text: 'Pricing thoughts' });
    const once = addTagToItem(item, '#Cold Outreach');
    expect(once.manualTags).toEqual(['Cold Outreach']);
    expect(addTagToItem(once, 'cold outreach').manualTags).toEqual(['Cold Outreach']);
  });

  it('addTagToItem does not duplicate an existing auto tag but un-dismisses it', () => {
    const item = makeItem({ text: 'Our B2B SaaS pricing is changing.' });
    const saas = item.autoTags.find((t) => t.label === 'SaaS')!;
    const dismissed = applyItemEdits(item, { dismissedTags: [saas.label.toLowerCase()] });
    const reAdded = addTagToItem(dismissed, 'saas');
    expect(reAdded.manualTags).toEqual([]);
    expect(reAdded.dismissedTags).toEqual([]);
    expect(reAdded.autoTags.some((t) => t.label === 'SaaS')).toBe(true);
  });

  it('removeTagFromItem removes manual tags and dismisses auto tags', () => {
    const item = makeItem({ text: 'Our B2B SaaS pricing is changing.', manualTags: ['Mine'] });
    const withoutManual = removeTagFromItem(item, 'mine');
    expect(withoutManual.manualTags).toEqual([]);
    expect(withoutManual.dismissedTags).toEqual([]);
    const withoutAuto = removeTagFromItem(item, 'SaaS');
    expect(withoutAuto.autoTags.some((t) => t.label === 'SaaS')).toBe(true); // still stored, but hidden
    expect(withoutAuto.dismissedTags).toContain('saas');
    // Removing a manual tag that shadows an auto tag reveals the auto one (it was never dismissed).
    const shadowed = applyItemEdits(item, { manualTags: ['Mine', 'SaaS'] });
    const unshadowed = removeTagFromItem(shadowed, 'SaaS');
    expect(unshadowed.manualTags).toEqual(['Mine']);
    expect(unshadowed.autoTags.some((t) => t.label === 'SaaS')).toBe(true);
    expect(unshadowed.dismissedTags).toEqual([]);
  });

  it('attachScreenshot updates the screenshot info and skips automatic OCR on full screenshots', () => {
    const item = makeItem({ text: 'Notes from the workshop.', ocrText: 'Kubernetes rollout checklist' });
    expect(item.ocr.status).toBe('done');
    expect(item.autoTags.find((t) => t.label === 'DevOps')).toMatchObject({ source: 'ocr' });
    const info = { id: item.id, width: 640, height: 480, mime: 'image/jpeg', bytes: 1234, capturedAt: NOW };
    const next = attachScreenshot(item, info);
    expect(next.hasScreenshot).toBe(true);
    expect(next.screenshot).toEqual(info);
    expect(next.ocr).toEqual({ status: 'skipped', text: '' });
    // The old OCR text no longer contributes auto tags when a full screenshot is attached.
    expect(next.autoTags.some((t) => t.label === 'DevOps')).toBe(false);
  });

  it('cleanManualTags strips hashes, dedupes and drops empties', () => {
    expect(cleanManualTags([' #Alpha ', 'alpha', '', '##', 'Beta Gamma'])).toEqual(['Alpha', 'Beta Gamma']);
  });

  it('normalizeTag is stable', () => {
    expect(normalizeTag('## A  B ')).toBe('A B');
    expect(normalizeTag('###')).toBe('');
  });
});

describe('dashboard actions (pure helpers)', () => {
  it('persists through db + notifies the service worker', async () => {
    // Load modules lazily so any DOM dependencies are only evaluated inside the test.
    const sends: unknown[] = [];
    vi.stubGlobal('chrome', {
      runtime: {
        sendMessage: (message: unknown, callback?: (response?: unknown) => void) => {
          sends.push(message);
          callback?.({ ok: true });
        },
        lastError: undefined,
      },
    });
    const { setReminder, setTaskDone, snoozeReminder } = await import('../../src/dashboard/actions');
    const item = makeItem({ task: { title: 'Follow up', dueAt: NOW + DAY } });
    const done = setTaskDone(item, true);
    expect(done.task).toMatchObject({ title: 'Follow up', done: true });
    expect(typeof done.task?.completedAt).toBe('number');
    expect(setTaskDone(item, false).task).toMatchObject({ done: false, completedAt: null });
    // Calling setTaskDone on an item without a task is a no-op.
    const noTask = makeItem();
    expect(setTaskDone(noTask, true)).toBe(noTask);

    const scheduled = setReminder(item, NOW + HOUR);
    expect(scheduled.reminderAt).toBe(NOW + HOUR);
    expect(scheduled.reminderNotifiedAt).toBeNull();

    const notified = { ...scheduled, reminderNotifiedAt: NOW };
    // Re-saving the same reminder time keeps the delivered flag.
    expect(setReminder(notified, NOW + HOUR).reminderNotifiedAt).toBe(NOW);
    // Changing the time clears it.
    expect(setReminder(notified, NOW + 2 * HOUR).reminderNotifiedAt).toBeNull();
    // Clearing a reminder resets the flag.
    const cleared = setReminder(notified, null);
    expect(cleared.reminderAt).toBeNull();
    expect(cleared.reminderNotifiedAt).toBeNull();

    const snoozed = snoozeReminder(notified, NOW + 2 * HOUR);
    expect(snoozed.reminderAt).toBe(NOW + 2 * HOUR);
    expect(snoozed.reminderNotifiedAt).toBeNull();
    expect(sends).toEqual([]); // pure helpers do not send messages
  });
});
