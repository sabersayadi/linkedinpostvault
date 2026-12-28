export type ItemKind = 'post' | 'article' | 'page';

export type ProcessingStatus = 'pending' | 'processing' | 'done' | 'error' | 'skipped';

export type TagSource = 'hashtag' | 'topic' | 'keyword' | 'ocr' | 'ai';

export type SavedCategory = 'Learning' | 'Action/Task' | 'Job Opportunity' | 'Event';

export interface CategoryOverrides {
  include: SavedCategory[];
  exclude: SavedCategory[];
}

export interface AutoTag {
  label: string;
  score: number;
  source: TagSource;
}

export interface Author {
  name: string;
  headline?: string;
  profileUrl?: string;
  country?: string;
}

export interface Task {
  title: string;
  dueAt?: number | null;
  done: boolean;
  completedAt?: number | null;
}

export interface OcrState {
  status: ProcessingStatus;
  text: string;
  confidence?: number;
  processedAt?: number;
  error?: string;
  engine?: string;
}

export interface AiState {
  status: 'idle' | 'processing' | 'done' | 'error' | 'disabled';
  summary?: string;
  model?: string;
  error?: string;
  processedAt?: number;
}

export interface ScreenshotInfo {
  id: string;
  width: number;
  height: number;
  mime: string;
  bytes: number;
  brightness?: number;
  palette?: string[];
  capturedAt: number;
}

export interface ScreenshotRecord extends ScreenshotInfo {
  blob: Blob;
}

/** Lightweight item stored in the `items` object store. Screenshots live separately. */
export interface SavedItem {
  id: string;
  kind: ItemKind;
  source: 'linkedin';
  url: string;
  postUrn?: string;
  /** Direct HTTP(S) links captured from the post container. */
  links?: string[];
  author: Author;
  text: string;
  pageTitle?: string;
  savedAt: number;
  createdAt: number;
  updatedAt: number;

  note: string;
  comment: string;
  manualTags: string[];
  /** Current rule-based category assignments after owner overrides. */
  categories?: SavedCategory[];
  /** Owner choices that add categories or suppress future automatic matches. */
  categoryOverrides?: CategoryOverrides;
  autoTags: AutoTag[];
  aiTags: AutoTag[];
  dismissedTags: string[];
  hasScreenshot: boolean;
  screenshot?: ScreenshotInfo;
  ocr: OcrState;
  ai: AiState;
  task?: Task;
  reminderAt?: number | null;
  reminderNotifiedAt?: number | null;
  isDemo?: boolean;
}

/** A post as detected by the LinkedIn content script. */
export interface DetectedPost {
  key: string;
  urn?: string;
  url: string;
  author: Author;
  text: string;
  snippet: string;
  pageTitle: string;
  savedAt?: number;
  isVisible: boolean;
  metrics?: {
    reactions?: string;
    comments?: string;
    reposts?: string;
  };
  mediaKind?: 'image' | 'video' | 'document' | 'poll' | 'none';
  rect?: { top: number; left: number; width: number; height: number };
  viewport?: { width: number; height: number; dpr: number };
}

export interface ScanResult {
  supported: boolean;
  pageType: 'feed' | 'post' | 'other';
  pageTitle: string;
  pageUrl: string;
  posts: DetectedPost[];
}

export interface CapturedPostRect {
  ok: boolean;
  key: string;
  rect?: { top: number; left: number; width: number; height: number };
  viewport?: { width: number; height: number; dpr: number };
  reason?: string;
}

export interface ExtractedPage {
  title: string;
  url: string;
  description: string;
  siteName: string;
  author?: string;
}

export interface Settings {
  aiEnabled: boolean;
  aiBaseUrl: string;
  aiApiKey: string;
  aiModel: string;
  aiVision: boolean;
  driveClientId?: string;
  driveLastSyncAt?: number;
}

export const DEFAULT_SETTINGS: Settings = {
  aiEnabled: false,
  aiBaseUrl: 'https://api.openai.com/v1',
  aiApiKey: '',
  aiModel: 'gpt-4o-mini',
  aiVision: true,
  driveClientId: '',
};

export const RECENT_ITEM_TTL = 1000 * 60 * 60 * 24 * 30;
