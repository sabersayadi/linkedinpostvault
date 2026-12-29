import { BrandMark, Icon, type IconName } from '../../ui/Icon';
import { useTheme } from '../../ui/useTheme';
import { themeToggleLabel } from '../../lib/theme';

export type View = 'library' | 'profiles' | 'deadlines' | 'tasks' | 'reminders' | 'tags' | 'category-learning' | 'category-action' | 'category-jobs' | 'category-events';

interface SidebarProps {
  view: View;
  counts: { library: number; profiles: number; deadlines: number; tasks: number; reminders: number; tags: number; learning: number; action: number; jobs: number; events: number };
  onNavigate: (view: View) => void;
  onOpenSettings: () => void;
  onOpenLinkedIn: () => void;
}

const NAV: Array<{ view: View; label: string; icon: IconName; countKey: keyof SidebarProps['counts']; hint: string }> = [
  { view: 'library', label: 'Saved posts', icon: 'book', countKey: 'library', hint: 'Everything you saved' },
  { view: 'profiles', label: 'Profiles', icon: 'user', countKey: 'profiles', hint: 'Saved LinkedIn profile PDF snapshots' },
  { view: 'deadlines', label: 'Deadlines', icon: 'clock', countKey: 'deadlines', hint: 'Posts with application or registration deadlines' },
  { view: 'tasks', label: 'Tasks', icon: 'checkSquare', countKey: 'tasks', hint: 'Open follow-ups' },
  { view: 'reminders', label: 'Reminders', icon: 'bell', countKey: 'reminders', hint: 'Upcoming nudges' },
  { view: 'tags', label: 'Tags', icon: 'tag', countKey: 'tags', hint: 'Topics in your vault' },
];

const CATEGORY_NAV: Array<{ view: View; label: string; countKey: 'learning' | 'action' | 'jobs' | 'events'; hint: string }> = [
  { view: 'category-learning', label: 'Learning', countKey: 'learning', hint: 'Posts to learn from' },
  { view: 'category-action', label: 'Action/Task', countKey: 'action', hint: 'Posts with suggested actions' },
  { view: 'category-jobs', label: 'Job Opportunity', countKey: 'jobs', hint: 'Hiring and job posts' },
  { view: 'category-events', label: 'Event', countKey: 'events', hint: 'Events, webinars and meetups' },
];

export function Sidebar({ view, counts, onNavigate, onOpenSettings, onOpenLinkedIn }: SidebarProps) {
  const { theme, toggleTheme } = useTheme();
  const toggleLabel = themeToggleLabel(theme);
  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <BrandMark size={38} />
        <div>
          <div className="sidebar-name serif">PostVault</div>
          <div className="sidebar-tagline">Your LinkedIn memory</div>
        </div>
      </div>

      <div className="sidebar-section-label">Workspace</div>
      <nav className="sidebar-nav" aria-label="Main">
        {NAV.map((entry) => {
          const count = counts[entry.countKey];
          const active = view === entry.view;
          return (
            <button
              key={entry.view}
              type="button"
              className={`sidebar-link${active ? ' is-active' : ''}`}
              onClick={() => onNavigate(entry.view)}
              aria-current={active ? 'page' : undefined}
              title={entry.hint}
            >
              <Icon name={entry.icon} size={18} />
              <span className="sidebar-link-label">{entry.label}</span>
              <span className={`sidebar-count${count === 0 ? ' is-zero' : ''}`}>{count}</span>
            </button>
          );
        })}
      </nav>

      <div className="sidebar-section-label sidebar-category-label">Categories</div>
      <nav className="sidebar-nav" aria-label="Saved post categories">
        {CATEGORY_NAV.map((entry) => {
          const count = counts[entry.countKey];
          const active = view === entry.view;
          return (
            <button
              key={entry.view}
              type="button"
              className={`sidebar-link sidebar-category-link${active ? ' is-active' : ''}`}
              onClick={() => onNavigate(entry.view)}
              aria-current={active ? 'page' : undefined}
              title={entry.hint}
            >
              <span className="category-dot" aria-hidden="true" />
              <span className="sidebar-link-label">{entry.label}</span>
              <span className={`sidebar-count${count === 0 ? ' is-zero' : ''}`}>{count}</span>
            </button>
          );
        })}
      </nav>

      <div className="sidebar-spacer" />

      <div className="sidebar-tip">
        <div className="sidebar-tip-icon">
          <Icon name="bookmark" size={16} />
        </div>
        <strong>Save from LinkedIn</strong>
        <p>Open a post, then click the PostVault icon in your toolbar. It opens beside the page.</p>
        <button type="button" className="sidebar-tip-link" onClick={onOpenLinkedIn}>
          Open LinkedIn <Icon name="arrowUpRight" size={13} />
        </button>
      </div>

      <div className="sidebar-footer">
        <button type="button" className="sidebar-settings" onClick={onOpenSettings}>
          <Icon name="settings" size={17} />
          <span>Settings</span>
          <Icon name="chevronRight" size={14} className="sidebar-settings-chev" />
        </button>
        <button
          type="button"
          className="sidebar-theme-toggle"
          onClick={toggleTheme}
          aria-label={toggleLabel}
          aria-pressed={theme === 'dark'}
          title={toggleLabel}
          data-theme-toggle="true"
        >
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={16} />
        </button>
      </div>
    </aside>
  );
}
