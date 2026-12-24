import { useEffect } from 'react';
import { Icon } from '../../ui/Icon';

// ---------------------------------------------------------------------------
// Toasts
// ---------------------------------------------------------------------------

export interface Toast {
  id: number;
  message: string;
  kind: 'success' | 'error' | 'info';
}

export function Toasts({ toasts, onDismiss }: { toasts: Toast[]; onDismiss: (id: number) => void }) {
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast toast--${toast.kind}`}>
          <span className="toast-icon">
            <Icon name={toast.kind === 'success' ? 'check' : toast.kind === 'error' ? 'alert' : 'sparkles'} size={14} strokeWidth={2.2} />
          </span>
          <span className="toast-msg">{toast.message}</span>
          <button type="button" className="toast-close" onClick={() => onDismiss(toast.id)} aria-label="Dismiss notification">
            <Icon name="x" size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Confirm dialog
// ---------------------------------------------------------------------------

export interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void | Promise<void>;
}

export function ConfirmDialog({ request, busy, onCancel, onConfirm }: { request: ConfirmRequest; busy: boolean; onCancel: () => void; onConfirm: () => void }) {
  return (
    <div className="overlay overlay--center" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !busy) onCancel();
    }}>
      <div className="confirm-card" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
        <div className={`confirm-icon${request.danger ? ' is-danger' : ''}`}>
          <Icon name={request.danger ? 'trash' : 'alert'} size={20} />
        </div>
        <h2 id="confirm-title" className="serif confirm-title">{request.title}</h2>
        <p className="confirm-msg">{request.message}</p>
        <div className="confirm-actions">
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className={`btn ${request.danger ? 'btn-danger' : 'btn-primary'}`}
            onClick={onConfirm}
            disabled={busy}
            autoFocus
          >
            {busy ? <span className="spinner" /> : null}
            {request.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Lightbox
// ---------------------------------------------------------------------------

export interface LightboxState {
  url: string;
  caption: string;
  subtitle?: string;
  itemUrl?: string;
}

export function Lightbox({ state, onClose }: { state: LightboxState; onClose: () => void }) {
  useEffect(() => {
    document.body.classList.add('no-scroll');
    return () => document.body.classList.remove('no-scroll');
  }, []);

  return (
    <div className="overlay lightbox" role="dialog" aria-modal="true" aria-label="Screenshot preview" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <div className="lightbox-bar">
        <div className="lightbox-caption">
          <strong>{state.caption}</strong>
          {state.subtitle && <span>{state.subtitle}</span>}
        </div>
        <div className="lightbox-actions">
          {state.itemUrl && (
            <a className="btn btn-secondary btn-sm" href={state.itemUrl} target="_blank" rel="noreferrer">
              <Icon name="external" size={13} /> Open original
            </a>
          )}
          <button type="button" className="icon-btn on-dark" onClick={onClose} aria-label="Close preview">
            <Icon name="x" size={20} />
          </button>
        </div>
      </div>
      <div className="lightbox-stage" onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}>
        <img src={state.url} alt={state.caption} />
      </div>
    </div>
  );
}
