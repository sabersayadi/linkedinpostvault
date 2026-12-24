import { Icon } from '../../ui/Icon';
import type { SavedItem } from '../../lib/types';
import { avatarGradient, formatDateTime, formatRelativeTime, initials, truncate } from '../../lib/utils';

interface RemindersViewProps {
  items: SavedItem[];
  onSnooze: (item: SavedItem) => void;
  onClearReminder: (item: SavedItem) => void;
  onOpenItem: (id: string) => void;
  onGoLibrary: () => void;
}

function countdown(ts: number, now: number): string {
  const diff = ts - now;
  if (diff <= 0) return 'now';
  const minutes = Math.round(diff / 60_000);
  if (minutes < 60) return `in ${Math.max(1, minutes)} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `in ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  const days = Math.round(hours / 24);
  return `in ${days} ${days === 1 ? 'day' : 'days'}`;
}

function DateBadge({ ts }: { ts: number }) {
  const d = new Date(ts);
  return (
    <div className="date-badge" aria-hidden="true">
      <span className="date-badge-month">{d.toLocaleDateString(undefined, { month: 'short' })}</span>
      <span className="date-badge-day serif">{d.getDate()}</span>
    </div>
  );
}

export function RemindersView({ items, onSnooze, onClearReminder, onOpenItem, onGoLibrary }: RemindersViewProps) {
  const now = Date.now();
  const withReminders = items.filter((item) => item.reminderAt);
  const upcoming = withReminders
    .filter((item) => !item.reminderNotifiedAt && (item.reminderAt as number) > now)
    .sort((a, b) => (a.reminderAt as number) - (b.reminderAt as number));
  const past = withReminders
    .filter((item) => item.reminderNotifiedAt || (item.reminderAt as number) <= now)
    .sort((a, b) => (b.reminderAt as number) - (a.reminderAt as number));

  const next = upcoming[0];

  return (
    <div className="view">
      <header className="view-head">
        <div>
          <p className="eyebrow">Reminders</p>
          <h1 className="serif view-title">Nudges that show up on time.</h1>
          <p className="view-sub">Reminders fire as Chrome notifications with the post, your note and the task right there. Snooze or clear them any time.</p>
        </div>
      </header>

      {withReminders.length === 0 ? (
        <div className="no-results">
          <div className="no-results-icon no-results-icon--amber">
            <Icon name="bell" size={24} />
          </div>
          <h2 className="serif no-results-title">Nothing scheduled.</h2>
          <p className="no-results-sub">
            Add a reminder while saving a post — or open any saved item and set one in the Reminder section. Chrome will notify you even when this tab is closed.
          </p>
          <button type="button" className="btn btn-secondary" onClick={onGoLibrary}>
            <Icon name="book" size={14} /> Back to library
          </button>
        </div>
      ) : (
        <>
          {next && (
            <div className="next-reminder">
              <div className="next-reminder-icon">
                <Icon name="bellRing" size={20} />
              </div>
              <div className="next-reminder-body">
                <span className="next-reminder-label">Next up · {countdown(next.reminderAt as number, now)}</span>
                <strong className="serif next-reminder-title">{formatDateTime(next.reminderAt as number, now)}</strong>
                <span className="next-reminder-sub">
                  {next.task?.title ? `${next.task.title} — ` : ''}
                  {next.author.name}
                </span>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => onOpenItem(next.id)}>
                View <Icon name="arrowRight" size={13} />
              </button>
            </div>
          )}

          {upcoming.length > 0 && (
            <section className="reminder-group">
              <div className="section-head">
                <div className="section-head-title">
                  <h2 className="serif section-title">Upcoming</h2>
                  <span className="section-count">{upcoming.length}</span>
                </div>
                <span className="section-hint">Chrome will notify you at these times</span>
              </div>
              <ul className="reminder-list">
                {upcoming.map((item) => {
                  const ts = item.reminderAt as number;
                  return (
                    <li key={item.id} className="reminder-row">
                      <DateBadge ts={ts} />
                      <div className="reminder-main">
                        <div className="reminder-when">
                          <span className="reminder-time">{formatDateTime(ts, now)}</span>
                          <span className="pill pill-amber">{countdown(ts, now)}</span>
                        </div>
                        <button type="button" className="reminder-title" onClick={() => onOpenItem(item.id)}>
                          {item.task?.title || truncate(item.note || item.text || item.pageTitle || 'Saved LinkedIn post', 80)}
                        </button>
                        <div className="reminder-context">
                          <span className="avatar" style={{ width: 20, height: 20, fontSize: 8, background: avatarGradient(item.author.name) }}>
                            {initials(item.author.name)}
                          </span>
                          <span>{item.author.name}</span>
                          {item.note.trim() && item.task?.title && (
                            <>
                              <span className="task-context-dot">·</span>
                              <span className="task-context-text">{truncate(item.note, 84)}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="reminder-actions">
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onSnooze(item)} title="Move this reminder 24 hours later">
                          <Icon name="clock" size={13} /> Snooze 1 day
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onClearReminder(item)}>
                          Clear
                        </button>
                        <button type="button" className="icon-btn sm" onClick={() => onOpenItem(item.id)} title="Open saved item" aria-label="Open saved item">
                          <Icon name="arrowRight" size={16} />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {past.length > 0 && (
            <section className="reminder-group reminder-group--past">
              <div className="section-head">
                <div className="section-head-title">
                  <h2 className="serif section-title">Past</h2>
                  <span className="section-count">{past.length}</span>
                </div>
                <span className="section-hint">Already delivered or passed</span>
              </div>
              <ul className="reminder-list">
                {past.map((item) => {
                  const ts = item.reminderAt as number;
                  return (
                    <li key={item.id} className="reminder-row reminder-row--past">
                      <DateBadge ts={ts} />
                      <div className="reminder-main">
                        <div className="reminder-when">
                          <span className="reminder-time">{formatDateTime(ts, now)}</span>
                          <span className={`pill ${item.reminderNotifiedAt ? 'pill-emerald' : 'pill-neutral'}`}>
                            <Icon name={item.reminderNotifiedAt ? 'check' : 'clock'} size={11} />
                            {item.reminderNotifiedAt ? 'Sent' : 'Passed'}
                          </span>
                          <span className="reminder-ago">{formatRelativeTime(ts, now)}</span>
                        </div>
                        <button type="button" className="reminder-title" onClick={() => onOpenItem(item.id)}>
                          {item.task?.title || truncate(item.note || item.text || item.pageTitle || 'Saved LinkedIn post', 80)}
                        </button>
                        <div className="reminder-context">
                          <span className="avatar" style={{ width: 20, height: 20, fontSize: 8, background: avatarGradient(item.author.name) }}>
                            {initials(item.author.name)}
                          </span>
                          <span>{item.author.name}</span>
                        </div>
                      </div>
                      <div className="reminder-actions">
                        {item.task?.title && !item.task.done && item.reminderNotifiedAt && (
                          <span className="pill pill-amber">Task still open</span>
                        )}
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onClearReminder(item)}>
                          Clear
                        </button>
                        <button type="button" className="icon-btn sm" onClick={() => onOpenItem(item.id)} title="Open saved item" aria-label="Open saved item">
                          <Icon name="arrowRight" size={16} />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
