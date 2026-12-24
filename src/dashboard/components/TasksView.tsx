import { Icon } from '../../ui/Icon';
import type { SavedItem } from '../../lib/types';
import { avatarGradient, formatDueDate, initials, startOfDay, truncate } from '../../lib/utils';

interface TasksViewProps {
  items: SavedItem[];
  onToggleTask: (item: SavedItem) => void;
  onOpenItem: (id: string) => void;
  onGoLibrary: () => void;
}

interface TaskGroup {
  key: string;
  title: string;
  hint: string;
  items: SavedItem[];
}

function buildGroups(items: SavedItem[], now: number): { groups: TaskGroup[]; stats: { open: number; overdue: number; today: number; done: number } } {
  const withTasks = items.filter((item) => item.task?.title);
  const open = withTasks.filter((item) => !item.task?.done);
  const todayStart = startOfDay(now);
  const day = 86_400_000;
  const overdue: SavedItem[] = [];
  const today: SavedItem[] = [];
  const upcoming: SavedItem[] = [];
  const noDate: SavedItem[] = [];
  const done: SavedItem[] = [];

  for (const item of withTasks) {
    const task = item.task!;
    if (task.done) {
      done.push(item);
      continue;
    }
    if (!task.dueAt) {
      noDate.push(item);
      continue;
    }
    if (startOfDay(task.dueAt) < todayStart) overdue.push(item);
    else if (startOfDay(task.dueAt) === todayStart) today.push(item);
    else upcoming.push(item);
  }

  const byDue = (a: SavedItem, b: SavedItem) => (a.task?.dueAt ?? Number.MAX_SAFE_INTEGER) - (b.task?.dueAt ?? Number.MAX_SAFE_INTEGER);
  overdue.sort(byDue);
  upcoming.sort(byDue);
  done.sort((a, b) => (b.task?.completedAt ?? 0) - (a.task?.completedAt ?? 0));
  noDate.sort((a, b) => b.savedAt - a.savedAt);

  const groups: TaskGroup[] = [
    { key: 'overdue', title: 'Overdue', hint: 'Past their due date', items: overdue },
    { key: 'today', title: 'Today', hint: 'Due before the day is out', items: today },
    { key: 'upcoming', title: 'Upcoming', hint: 'Scheduled ahead', items: upcoming },
    { key: 'nodate', title: 'No due date', hint: 'Someday / when you get to it', items: noDate },
    { key: 'done', title: 'Completed', hint: 'Follow-ups you finished', items: done },
  ].filter((group) => group.items.length > 0);

  return {
    groups,
    stats: { open: open.length, overdue: overdue.length + today.filter((item) => (item.task?.dueAt ?? 0) < now).length, today: today.length, done: done.length },
  };
}

export function TasksView({ items, onToggleTask, onOpenItem, onGoLibrary }: TasksViewProps) {
  const now = Date.now();
  const { groups, stats } = buildGroups(items, now);

  return (
    <div className="view">
      <header className="view-head">
        <div>
          <p className="eyebrow">Tasks</p>
          <h1 className="serif view-title">Follow-ups, finished.</h1>
          <p className="view-sub">Every task lives next to the post that inspired it. Tick one off here and it stays attached to the source.</p>
        </div>
      </header>

      <div className="stat-row">
        <div className="stat-card">
          <span className="stat-label">Open</span>
          <strong className="serif stat-value">{stats.open}</strong>
          <span className="stat-hint">still to do</span>
        </div>
        <div className={`stat-card${stats.overdue > 0 ? ' stat-card--rose' : ''}`}>
          <span className="stat-label">Overdue</span>
          <strong className="serif stat-value">{stats.overdue}</strong>
          <span className="stat-hint">{stats.overdue > 0 ? 'needs attention' : 'nothing late'}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Due today</span>
          <strong className="serif stat-value">{stats.today}</strong>
          <span className="stat-hint">on your plate</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Completed</span>
          <strong className="serif stat-value">{stats.done}</strong>
          <span className="stat-hint">wrapped up</span>
        </div>
      </div>

      {groups.length === 0 ? (
        <div className="no-results">
          <div className="no-results-icon">
            <Icon name="checkSquare" size={24} />
          </div>
          <h2 className="serif no-results-title">No tasks yet.</h2>
          <p className="no-results-sub">
            When you save a post from the side panel, add a task title and an optional due date. It will show up here with a link back to the post.
          </p>
          <button type="button" className="btn btn-secondary" onClick={onGoLibrary}>
            <Icon name="book" size={14} /> Back to library
          </button>
        </div>
      ) : (
        <div className="task-groups">
          {groups.map((group) => (
            <section key={group.key} className={`task-group task-group--${group.key}`}>
              <div className="section-head">
                <div className="section-head-title">
                  <h2 className="serif section-title">{group.title}</h2>
                  <span className={`section-count${group.key === 'overdue' ? ' is-rose' : ''}`}>{group.items.length}</span>
                </div>
                <span className="section-hint">{group.hint}</span>
              </div>
              <ul className="task-list">
                {group.items.map((item) => {
                  const task = item.task!;
                  const overdue = !task.done && Boolean(task.dueAt) && startOfDay(task.dueAt as number) < startOfDay(now);
                  const dueLabel = task.done
                    ? task.completedAt
                      ? `Completed ${formatDueDate(task.completedAt, now).replace(/^Due /, '')}`
                      : 'Completed'
                    : task.dueAt
                      ? formatDueDate(task.dueAt, now)
                      : 'No due date';
                  return (
                    <li key={item.id} className={`task-row${task.done ? ' is-done' : ''}`}>
                      <button
                        type="button"
                        className={`task-check task-check--lg${task.done ? ' is-done' : ''}`}
                        role="checkbox"
                        aria-checked={task.done}
                        aria-label={task.done ? `Mark “${task.title}” as not done` : `Mark “${task.title}” as done`}
                        onClick={() => onToggleTask(item)}
                        title={task.done ? 'Mark as not done' : 'Mark as done'}
                      >
                        {task.done && <Icon name="check" size={14} strokeWidth={3} />}
                      </button>
                      <div className="task-main">
                        <button type="button" className="task-title" onClick={() => onOpenItem(item.id)}>
                          {task.title}
                        </button>
                        <div className="task-context">
                          <span className="avatar" style={{ width: 22, height: 22, fontSize: 8.5, background: avatarGradient(item.author.name) }}>
                            {initials(item.author.name)}
                          </span>
                          <span className="task-context-author">{item.author.name}</span>
                          <span className="task-context-dot">·</span>
                          <span className="task-context-text">{truncate(item.note || item.text || item.pageTitle || 'Saved LinkedIn item', 92)}</span>
                        </div>
                      </div>
                      <span className={`pill ${task.done ? 'pill-emerald' : overdue ? 'pill-rose' : task.dueAt && startOfDay(task.dueAt) === startOfDay(now) ? 'pill-amber' : 'pill-neutral'} task-due`}>
                        {task.done && <Icon name="check" size={11} />}
                        {dueLabel}
                      </span>
                      <div className="task-actions">
                        {item.url && (
                          <a className="icon-btn sm" href={item.url} target="_blank" rel="noreferrer" title="Open original on LinkedIn" aria-label="Open original on LinkedIn">
                            <Icon name="external" size={15} />
                          </a>
                        )}
                        <button type="button" className="icon-btn sm" onClick={() => onOpenItem(item.id)} title="Open saved item" aria-label="Open saved item">
                          <Icon name="arrowRight" size={16} />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
