import type { CategoryOverrides, SavedCategory, SavedItem } from './types';
export type { SavedCategory } from './types';

export const SAVED_CATEGORIES: readonly SavedCategory[] = ['Learning', 'Action/Task', 'Job Opportunity', 'Event'];

const LEARNING_RE = /\b(?:learn(?:ing|ed|ings)?|lessons?|tutorials?|guides?|how[\s-]+to|frameworks?|research|courses?|takeaways|insights?)\b/iu;
const ACTION_RE = /\b(?:actionable|checklist|next steps?|steps to|try this|implement|follow[\s-]?up|build|create|start here|do this)\b/iu;
const JOB_RE = /\b(?:we(?:'re| are) hiring|hiring|job openings?|job opportunities|open roles?|role is open|apply now|careers?|recruiting|position available)\b/iu;
const EVENT_RE = /\b(?:events?|webinars?|conferences?|meetups?|summits?|workshops?|rsvp|register now|live sessions?|speakers?|panel discussions?|networking)\b/iu;

/** Deterministic local rules; category assignment never calls the optional AI provider. */
export function classifyCategories(item: Pick<SavedItem, 'text' | 'links'>): SavedCategory[] {
  const text = item.text ?? '';
  const links = (item.links ?? []).map((link) => {
    try {
      const url = new URL(link);
      return `${url.hostname} ${url.pathname} ${url.search}`;
    } catch {
      return link;
    }
  }).join(' ');
  const content = `${text}\n${links}`;
  const categories: SavedCategory[] = [];
  if (LEARNING_RE.test(content) || /\b(?:guide|learn|course|tutorial|research)\b/iu.test(links)) categories.push('Learning');
  if (ACTION_RE.test(text)) categories.push('Action/Task');
  if (JOB_RE.test(text) || /\b(?:jobs?|careers?|hiring)\b/iu.test(links)) categories.push('Job Opportunity');
  if (EVENT_RE.test(text) || /\b(?:events?|webinars?|conferences?|meetups?|summits?|workshops?)\b/iu.test(links)) categories.push('Event');
  return categories;
}

export function categoryOverridesFor(item: Pick<SavedItem, 'categoryOverrides'>): CategoryOverrides {
  return {
    include: SAVED_CATEGORIES.filter((category) => item.categoryOverrides?.include?.includes(category)),
    exclude: SAVED_CATEGORIES.filter((category) => item.categoryOverrides?.exclude?.includes(category)),
  };
}

/** Return current local rule matches with saved owner overrides applied. */
export function assignedCategories(item: Pick<SavedItem, 'text' | 'links' | 'categoryOverrides'>): SavedCategory[] {
  const automatic = classifyCategories(item);
  const overrides = categoryOverridesFor(item);
  return SAVED_CATEGORIES.filter((category) =>
    overrides.include.includes(category) || (automatic.includes(category) && !overrides.exclude.includes(category)),
  );
}

/** Refresh persisted assignments after a record is created or its post data changes. */
export function withCategoryAssignments<T extends SavedItem>(item: T): T {
  return { ...item, categories: assignedCategories(item), categoryOverrides: categoryOverridesFor(item) };
}

/** Record an explicit owner choice, including the choice to suppress a future automatic match. */
export function setCategoryAssignment(item: SavedItem, category: SavedCategory, assigned: boolean): SavedItem {
  const automatic = classifyCategories(item);
  const overrides = categoryOverridesFor(item);
  const include = new Set(overrides.include);
  const exclude = new Set(overrides.exclude);
  include.delete(category);
  exclude.delete(category);
  if (assigned !== automatic.includes(category)) (assigned ? include : exclude).add(category);
  return withCategoryAssignments({
    ...item,
    categoryOverrides: {
      include: SAVED_CATEGORIES.filter((entry) => include.has(entry)),
      exclude: SAVED_CATEGORIES.filter((entry) => exclude.has(entry)),
    },
    updatedAt: Date.now(),
  });
}
