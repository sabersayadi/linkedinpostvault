import { normalizeTag } from './tags';
import type { AutoTag, SavedItem, Settings } from './types';

export interface AiEnrichment {
  summary: string;
  tags: AutoTag[];
  model: string;
}

function chatCompletionsUrl(baseUrl: string): string {
  const base = baseUrl.trim().replace(/\/+$/, '');
  if (/\/chat\/completions$/i.test(base)) return base;
  return `${base}/chat/completions`;
}

function truncateForPrompt(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, max)}…`;
}

function buildUserText(item: SavedItem, ocrText: string): string {
  const lines = [
    `Author: ${item.author.name}${item.author.headline ? ` — ${item.author.headline}` : ''}`,
    `Post text:\n${truncateForPrompt(item.text || '(no text captured)', 5000)}`,
  ];
  if (item.note.trim()) lines.push(`My private note:\n${truncateForPrompt(item.note, 1200)}`);
  if (item.comment.trim()) lines.push(`My comment / take:\n${truncateForPrompt(item.comment, 1200)}`);
  if (ocrText.trim()) lines.push(`Text detected in the screenshot (on-device OCR, may contain errors):\n${truncateForPrompt(ocrText, 3500)}`);
  if (item.hasScreenshot) lines.push('A screenshot of the post is attached.');
  if (item.task?.title && !item.task.done) lines.push(`Open task: ${item.task.title}`);
  return lines.join('\n\n');
}

export function parseAiContent(raw: string): { summary: string; tags: string[] } {
  let text = raw.trim();
  if (text.startsWith('```')) {
    text = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  }
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) throw new Error('The AI response was not valid JSON.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new Error('The AI response was not valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object') throw new Error('The AI response was empty.');
  const obj = parsed as { summary?: unknown; tags?: unknown };
  const summary = typeof obj.summary === 'string' ? obj.summary.replace(/\s+/g, ' ').trim().slice(0, 400) : '';
  const seen = new Set<string>();
  const tags: string[] = [];
  if (Array.isArray(obj.tags)) {
    for (const value of obj.tags) {
      if (typeof value !== 'string') continue;
      const tag = normalizeTag(value);
      const key = tag.toLowerCase();
      if (tag.length < 2 || seen.has(key)) continue;
      seen.add(key);
      tags.push(tag);
      if (tags.length >= 6) break;
    }
  }
  if (!summary && tags.length === 0) throw new Error('The AI response did not include a summary or tags.');
  return { summary, tags };
}

function extractErrorMessage(status: number, body: string): string {
  try {
    const parsed = JSON.parse(body) as { error?: { message?: string } | string; message?: string };
    const message = typeof parsed.error === 'string' ? parsed.error : parsed.error?.message || parsed.message;
    if (message) return `AI request failed (${status}): ${message.slice(0, 220)}`;
  } catch {
    // Fall through to the generic message.
  }
  if (status === 401 || status === 403) return 'The AI provider rejected the API key.';
  if (status === 404) return 'The AI endpoint or model was not found. Check the base URL and model name.';
  if (status === 429) return 'The AI provider rate-limited the request. Try again in a moment.';
  return `AI request failed with status ${status}.`;
}

interface CallOptions {
  settings: Settings;
  system: string;
  userText: string;
  imageDataUrl?: string | null;
}

async function callChatCompletions(options: CallOptions): Promise<string> {
  const { settings } = options;
  if (!settings.aiApiKey.trim()) throw new Error('Add an API key in Settings first.');
  if (!settings.aiBaseUrl.trim()) throw new Error('Add an API base URL in Settings first.');
  if (!settings.aiModel.trim()) throw new Error('Add a model name in Settings first.');

  const userContent: unknown[] = [{ type: 'text', text: options.userText }];
  if (options.imageDataUrl) {
    userContent.push({ type: 'image_url', image_url: { url: options.imageDataUrl, detail: 'low' } });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60_000);
  try {
    const response = await fetch(chatCompletionsUrl(settings.aiBaseUrl), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.aiApiKey.trim()}`,
      },
      body: JSON.stringify({
        model: settings.aiModel.trim(),
        messages: [
          { role: 'system', content: options.system },
          { role: 'user', content: userContent },
        ],
      }),
      signal: controller.signal,
    });
    const body = await response.text();
    if (!response.ok) throw new Error(extractErrorMessage(response.status, body));
    let parsed: { choices?: Array<{ message?: { content?: unknown } }> };
    try {
      parsed = JSON.parse(body) as typeof parsed;
    } catch {
      throw new Error('The AI endpoint returned an unexpected response.');
    }
    const content = parsed.choices?.[0]?.message?.content;
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) {
      return content
        .map((part) => (part && typeof part === 'object' && 'text' in part ? String((part as { text?: unknown }).text ?? '') : ''))
        .join('\n');
    }
    throw new Error('The AI response did not contain a message.');
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw new Error('The AI request timed out.');
    if (error instanceof TypeError) {
      throw new Error('Could not reach the AI endpoint. Check the base URL, your connection, and site access permission.');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

const SYSTEM_PROMPT = [
  'You organize a personal LinkedIn bookmark vault.',
  'Analyze the post, the user notes and any screenshot content, then return ONLY a JSON object with this exact shape:',
  '{"summary": string, "tags": string[]}',
  'summary: one or two plain sentences (max 220 characters) capturing the core idea or takeaway. No hype, no "This post".',
  'tags: 3 to 6 concise Title Case topic tags (max 28 characters each), no leading #. Prefer specific skills, industries, methods, technologies and themes. Avoid generic tags such as LinkedIn, Post, Social Media, Content or Career unless genuinely central.',
  'Base every tag on actual evidence. If the screenshot adds information not in the post text (chart, slide, quote), include it. Do not invent facts.',
  'Return valid JSON only — no markdown, no commentary.',
].join(' ');

/** Ask an OpenAI-compatible chat model for a summary and tags. */
export async function enrichWithAi(item: SavedItem, settings: Settings, imageDataUrl?: string | null): Promise<AiEnrichment> {
  const ocrText = item.ocr?.status === 'done' ? item.ocr.text : '';
  const raw = await callChatCompletions({
    settings,
    system: SYSTEM_PROMPT,
    userText: buildUserText(item, ocrText),
    imageDataUrl: settings.aiVision ? imageDataUrl : null,
  });
  const parsed = parseAiContent(raw);
  return {
    summary: parsed.summary,
    tags: parsed.tags.map((label, index) => ({
      label,
      score: Math.max(0.7, 0.96 - index * 0.04),
      source: 'ai' as const,
    })),
    model: settings.aiModel.trim(),
  };
}
