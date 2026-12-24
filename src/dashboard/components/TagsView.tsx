import { Icon } from '../../ui/Icon';
import { collectTagStats } from '../../lib/search';
import type { SavedItem } from '../../lib/types';

interface TagsViewProps {
  items: SavedItem[];
  onSelectTag: (tag: string) => void;
  onGoLibrary: () => void;
}

export function TagsView({ items, onSelectTag, onGoLibrary }: TagsViewProps) {
  const stats = collectTagStats(items);
  const totalTagged = items.filter((item) => stats.some((stat) => item.manualTags.some((t) => t.toLowerCase() === stat.label.toLowerCase()) || item.autoTags.some((t) => t.label.toLowerCase() === stat.label.toLowerCase()) || item.aiTags.some((t) => t.label.toLowerCase() === stat.label.toLowerCase()))).length;

  return (
    <div className="view">
      <header className="view-head">
        <div>
          <p className="eyebrow">Tags</p>
          <h1 className="serif view-title">Topics that keep coming back.</h1>
          <p className="view-sub">
            {stats.length === 0
              ? 'Tags appear as you save posts.'
              : `${stats.length} ${stats.length === 1 ? 'tag' : 'tags'} across ${totalTagged} of ${items.length} ${items.length === 1 ? 'item' : 'items'}. Pick one to see everything filed under it.`}
          </p>
        </div>
      </header>

      <div className="tag-legend">
        <span className="tag-legend-item">
          <Icon name="tag" size={13} /> Manual — added by you
        </span>
        <span className="tag-legend-item">
          <Icon name="sparkles" size={13} /> Auto — on-device from text, hashtags &amp; topics
        </span>
        <span className="tag-legend-item">
          <Icon name="image" size={13} /> OCR — read from screenshot text
        </span>
        <span className="tag-legend-item">
          <Icon name="wand" size={13} /> AI — optional, from your configured model
        </span>
      </div>

      {stats.length === 0 ? (
        <div className="no-results">
          <div className="no-results-icon">
            <Icon name="tag" size={24} />
          </div>
          <h2 className="serif no-results-title">No tags yet.</h2>
          <p className="no-results-sub">Save a post and PostVault will tag it automatically from hashtags, topics and repeated keyphrases — including text read from its screenshot.</p>
          <button type="button" className="btn btn-secondary" onClick={onGoLibrary}>
            <Icon name="book" size={14} /> Back to library
          </button>
        </div>
      ) : (
        <div className="tag-grid">
          {stats.map((stat) => {
            const manualPct = stat.count > 0 ? Math.round((stat.manualCount / stat.count) * 100) : 0;
            return (
              <button key={stat.label} type="button" className="tag-card" onClick={() => onSelectTag(stat.label)}>
                <div className="tag-card-top">
                  <span className="tag-card-name">
                    <span className="tag-card-hash">#</span>
                    {stat.label}
                  </span>
                  <span className="tag-card-count">{stat.count}</span>
                </div>
                <div className="tag-card-bar" aria-hidden="true">
                  <span className="tag-card-bar-manual" style={{ width: `${manualPct}%` }} />
                </div>
                <div className="tag-card-foot">
                  <span>{stat.manualCount > 0 ? `${stat.manualCount} manual` : 'Auto-tagged'}</span>
                  {stat.autoCount > 0 && stat.manualCount > 0 && <span>· {stat.autoCount} auto</span>}
                  <Icon name="arrowRight" size={14} className="tag-card-arrow" />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
