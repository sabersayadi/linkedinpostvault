import { afterEach, describe, expect, it, vi } from 'vitest';
import { enrichWithAi, parseAiContent } from '../../src/lib/ai';
import { DEFAULT_SETTINGS, type Settings } from '../../src/lib/types';
import { makeItem } from './helpers';

describe('parseAiContent', () => {
  it('parses a plain JSON object', () => {
    const result = parseAiContent('{"summary":"Pricing should follow value, not competitors.","tags":["Pricing","SaaS","Packaging"]}');
    expect(result.summary).toBe('Pricing should follow value, not competitors.');
    expect(result.tags).toEqual(['Pricing', 'SaaS', 'Packaging']);
  });

  it('extracts JSON wrapped in markdown fences and surrounding prose', () => {
    const result = parseAiContent('Here is the result:\n```json\n{"summary":"A takeaway.","tags":["#Hiring","hiring","Cold Email"]}\n```\nHope that helps!');
    expect(result.summary).toBe('A takeaway.');
    expect(result.tags).toEqual(['Hiring', 'Cold Email']);
  });

  it('normalises tags: hashes stripped, deduped, short ones dropped, capped at six', () => {
    const result = parseAiContent(
      JSON.stringify({ summary: 'x', tags: ['#One', 'one', 'a', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 42, null] }),
    );
    expect(result.tags).toEqual(['One', 'Two', 'Three', 'Four', 'Five', 'Six']);
  });

  it('allows a response with tags only or summary only', () => {
    expect(parseAiContent('{"tags":["Alpha","Beta"]}')).toEqual({ summary: '', tags: ['Alpha', 'Beta'] });
    expect(parseAiContent('{"summary":"Only a summary."}')).toEqual({ summary: 'Only a summary.', tags: [] });
  });

  it('collapses whitespace and caps the summary length', () => {
    const result = parseAiContent(JSON.stringify({ summary: `  Line one\n\nline two ${'x'.repeat(500)}`, tags: ['Ok'] }));
    expect(result.summary).not.toContain('\n');
    expect(result.summary.length).toBeLessThanOrEqual(400);
  });

  it('throws helpful errors for invalid or empty responses', () => {
    expect(() => parseAiContent('not json at all')).toThrow(/not valid JSON/i);
    expect(() => parseAiContent('{"summary": broken}')).toThrow(/not valid JSON/i);
    expect(() => parseAiContent('{"summary":"","tags":[]}')).toThrow(/did not include/i);
    expect(() => parseAiContent('[1,2,3]')).toThrow(/not valid JSON/i);
  });
});

function settings(overrides: Partial<Settings> = {}): Settings {
  return { ...DEFAULT_SETTINGS, aiEnabled: true, aiApiKey: 'sk-test-key', aiModel: 'test-model', ...overrides };
}

describe('enrichWithAi', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('calls an OpenAI-compatible chat completions endpoint with text and returns tags + summary', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      choices: [{ message: { content: '{"summary":"Edge resizing cut latency.","tags":["Edge Computing","Performance"]}' } }],
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const item = makeItem({ text: 'We cut p95 latency by moving resizing to an edge worker.', note: 'Benchmark this.' });
    const result = await enrichWithAi(item, settings({ aiBaseUrl: 'https://api.example.com/v1/' }), null);

    expect(result.summary).toBe('Edge resizing cut latency.');
    expect(result.tags.map((t) => t.label)).toEqual(['Edge Computing', 'Performance']);
    expect(result.tags.every((t) => t.source === 'ai')).toBe(true);
    expect(result.model).toBe('test-model');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.example.com/v1/chat/completions');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer sk-test-key');
    const body = JSON.parse(String(init.body)) as { model: string; messages: Array<{ role: string; content: unknown }> };
    expect(body.model).toBe('test-model');
    expect(body.messages[0].role).toBe('system');
    const userContent = body.messages[1].content as Array<{ type: string; text?: string; image_url?: { url: string } }>;
    expect(userContent[0].type).toBe('text');
    expect(userContent[0].text).toContain('We cut p95 latency');
    expect(userContent[0].text).toContain('My private note');
    expect(userContent.some((part) => part.type === 'image_url')).toBe(false);
  });

  it('attaches a screenshot only when vision is enabled and an image is available', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: '{"summary":"s","tags":["T1"]}' } }] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const item = makeItem({ ocrText: 'Detected chart: retention up 12%' });

    await enrichWithAi(item, settings({ aiVision: true }), 'data:image/jpeg;base64,AAA');
    let body = JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    let userContent = body.messages[1].content as Array<{ type: string; image_url?: { url: string } }>;
    expect(userContent.some((part) => part.type === 'image_url' && part.image_url?.url === 'data:image/jpeg;base64,AAA')).toBe(true);
    expect(userContent[0]).toMatchObject({ type: 'text' });
    expect((userContent[0] as unknown as { text: string }).text).toContain('Detected chart: retention up 12%');

    await enrichWithAi(item, settings({ aiVision: false }), 'data:image/jpeg;base64,AAA');
    body = JSON.parse(String((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body));
    userContent = body.messages[1].content as Array<{ type: string }>;
    expect(userContent.some((part) => part.type === 'image_url')).toBe(false);
  });

  it('turns API errors into readable messages', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { message: 'Incorrect API key provided' } }), { status: 401 })));
    await expect(enrichWithAi(makeItem(), settings(), null)).rejects.toThrow('AI request failed (401): Incorrect API key provided');

    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 401 })));
    await expect(enrichWithAi(makeItem(), settings(), null)).rejects.toThrow('rejected the API key');

    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
    await expect(enrichWithAi(makeItem(), settings(), null)).rejects.toThrow('endpoint or model was not found');

    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 429 })));
    await expect(enrichWithAi(makeItem(), settings(), null)).rejects.toThrow('rate-limited');
  });

  it('handles network failures, malformed bodies and missing configuration', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    await expect(enrichWithAi(makeItem(), settings(), null)).rejects.toThrow('Could not reach the AI endpoint');

    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>oops</html>', { status: 200 })));
    await expect(enrichWithAi(makeItem(), settings(), null)).rejects.toThrow('unexpected response');

    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: 'I cannot do that.' } }] }), { status: 200 })));
    await expect(enrichWithAi(makeItem(), settings(), null)).rejects.toThrow(/not valid JSON/i);

    await expect(enrichWithAi(makeItem(), settings({ aiApiKey: '' }), null)).rejects.toThrow('API key');
  });

  it('appends /chat/completions only when the base URL does not already end with it', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: '{"summary":"s","tags":["T1"]}' } }] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await enrichWithAi(makeItem(), settings({ aiBaseUrl: 'https://proxy.example.com/v1/chat/completions' }), null);
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe('https://proxy.example.com/v1/chat/completions');
  });
});
