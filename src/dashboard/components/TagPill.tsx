import { Icon } from '../../ui/Icon';
import type { TagEntry } from '../../lib/tags';

const SOURCE_CLASS: Record<TagEntry['source'], string> = {
  manual: 'tag-manual',
  hashtag: 'tag-auto',
  topic: 'tag-auto',
  keyword: 'tag-auto',
  ocr: 'tag-ocr',
  ai: 'tag-ai',
};

interface TagPillProps {
  entry: TagEntry;
  onClick?: () => void;
  onRemove?: () => void;
  title?: string;
}

export function TagPill({ entry, onClick, onRemove, title }: TagPillProps) {
  const source = entry.source;
  const glyph = source === 'ai' ? 'wand' : source === 'ocr' ? 'image' : source === 'hashtag' ? null : source === 'manual' ? null : 'sparkles';
  const content = (
    <>
      {glyph && <Icon name={glyph} size={11} />}
      <span className="tag-label">{entry.label}</span>
      {onRemove && (
        <span
          role="button"
          tabIndex={0}
          className="tag-remove"
          aria-label={`Remove tag ${entry.label}`}
          onClick={(event) => {
            event.stopPropagation();
            onRemove();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              event.stopPropagation();
              onRemove();
            }
          }}
        >
          <Icon name="x" size={10} strokeWidth={2.6} />
        </span>
      )}
    </>
  );
  const cls = `tag ${SOURCE_CLASS[source]}`;
  if (onClick) {
    return (
      <button type="button" className={`${cls} tag-button`} onClick={onClick} title={title ?? `Filter by ${entry.label}`}>
        {content}
      </button>
    );
  }
  return (
    <span className={cls} title={title ?? SOURCE_LABEL[entry.source]}>
      {content}
    </span>
  );
}

export const SOURCE_LABEL: Record<TagEntry['source'], string> = {
  manual: 'Added by you',
  hashtag: 'From a hashtag',
  topic: 'Matched a topic',
  keyword: 'Repeated keyphrase',
  ocr: 'Found in the screenshot',
  ai: 'Suggested by AI',
};
