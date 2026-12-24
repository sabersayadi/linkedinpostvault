import { Icon, type IconName } from '../../ui/Icon';

interface EmptyStateProps {
  welcome: boolean;
  busy: 'demo' | null;
  onOpenLinkedIn: () => void;
  onTryDemo: () => void;
  onDismissWelcome: () => void;
}

const STEPS: Array<{ n: string; icon: IconName; title: string; body: string }> = [
  {
    n: '01',
    icon: 'linkedin',
    title: 'Spot a post worth keeping',
    body: 'Open LinkedIn in a tab and click the PostVault icon in your toolbar. The side panel opens beside the feed.',
  },
  {
    n: '02',
    icon: 'camera',
    title: 'Screenshot, note, task, remind',
    body: 'Pick the post. PostVault crops a screenshot, reads its text on-device and adds tags while you write a note or set a reminder.',
  },
  {
    n: '03',
    icon: 'search',
    title: 'Find it by anything you remember',
    body: 'Search the post, your notes, the tags, or a phrase that only appeared inside the screenshot. Filter by tasks, reminders and screenshots.',
  },
];

export function EmptyState({ welcome, busy, onOpenLinkedIn, onTryDemo }: EmptyStateProps) {
  return (
    <div className="empty">
      <div className="empty-hero">
        <div className="empty-badge">
          <span className="empty-badge-dot" />
          {welcome ? 'Welcome — PostVault is installed' : 'Local-first · Nothing leaves this browser'}
        </div>
        <h1 className="serif empty-title">
          Your LinkedIn memory,
          <br />
          <em>searchable.</em>
        </h1>
        <p className="empty-sub">
          Save the posts that matter with a screenshot, a note, a task and a reminder. PostVault reads the text inside your screenshots, tags everything automatically, and makes it all findable from one quiet dashboard.
        </p>
        <div className="empty-actions">
          <button type="button" className="btn btn-primary btn-lg" onClick={onOpenLinkedIn}>
            <Icon name="linkedin" size={17} /> Open LinkedIn to start saving
          </button>
          <button type="button" className="btn btn-secondary btn-lg" onClick={onTryDemo} disabled={busy !== null}>
            {busy === 'demo' ? <span className="spinner" /> : <Icon name="sparkles" size={16} />} {busy === 'demo' ? 'Building demo library…' : 'Try it with demo data'}
          </button>
        </div>
        <p className="empty-note">
          <Icon name="camera" size={13} /> Pin PostVault to your toolbar (puzzle-piece icon → pin) so the side panel is one click away. Shortcut: <span className="kbd">Alt</span> <span className="kbd">Shift</span> <span className="kbd">S</span>
        </p>
      </div>

      <div className="empty-steps">
        {STEPS.map((step) => (
          <div key={step.n} className="empty-step">
            <div className="empty-step-head">
              <span className="empty-step-icon">
                <Icon name={step.icon} size={19} />
              </span>
              <span className="empty-step-n serif">{step.n}</span>
            </div>
            <h2 className="empty-step-title">{step.title}</h2>
            <p className="empty-step-body">{step.body}</p>
          </div>
        ))}
      </div>

      <div className="empty-features">
        <span>
          <Icon name="cpu" size={14} /> On-device OCR with Tesseract.js
        </span>
        <span>
          <Icon name="sparkles" size={14} /> Automatic hashtag, topic &amp; keyphrase tags
        </span>
        <span>
          <Icon name="bell" size={14} /> Chrome reminders for follow-ups
        </span>
        <span>
          <Icon name="lock" size={14} /> Stored in this browser profile only
        </span>
      </div>
    </div>
  );
}
