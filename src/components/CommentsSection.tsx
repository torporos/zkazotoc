import { useMemo, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { PublicComment, ThemeMode, UserProfile } from '../types';
import { formatDateTime } from '../utils/format';
import { renderStudyMarkdown } from '../utils/markdown';
import { Avatar } from './Avatar';

interface CommentsSectionProps {
  comments: PublicComment[];
  profilesByHandle: Map<string, UserProfile>;
  currentUserHandle: string;
  canWrite: boolean;
  theme: ThemeMode;
  onAddComment: (text: string) => Promise<void>;
  onDeleteComment: (comment: PublicComment) => Promise<void>;
  onOpenUserProfile: (handle: string) => void;
  onOpenSettings: () => void;
  onOpenMyProfile: () => void;
}

function CommentText({ text }: { text: string }) {
  const html = useMemo(() => renderStudyMarkdown(text), [text]);
  return <div className="comment-text" dangerouslySetInnerHTML={{ __html: html }} />;
}

export function CommentsSection({
  comments,
  profilesByHandle,
  currentUserHandle,
  canWrite,
  theme,
  onAddComment,
  onDeleteComment,
  onOpenUserProfile,
  onOpenSettings,
  onOpenMyProfile,
}: CommentsSectionProps) {
  const [draft, setDraft] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const submitDraft = async () => {
    const trimmed = draft.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await onAddComment(trimmed);
      setDraft('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Odeslání komentáře selhalo.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitDraft();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      void submitDraft();
    }
  };

  const handleDelete = async (comment: PublicComment) => {
    setDeletingId(comment.id);
    setError(null);
    try {
      await onDeleteComment(comment);
      setConfirmDeleteId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Smazání komentáře selhalo.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="notes-section" aria-label="Veřejné komentáře">
      {comments.length > 0 ? (
        <ul className="notes-list">
          {comments.map((comment) => {
            const profile = profilesByHandle.get(comment.authorHandle);
            const displayName = profile?.displayName || comment.authorName;
            const isOwn =
              Boolean(currentUserHandle) && comment.authorHandle === currentUserHandle;
            return (
              <li key={comment.id} className="note-entry comment-entry">
                <div className="comment-header">
                  <button
                    type="button"
                    className="author-inline-btn"
                    onClick={() => onOpenUserProfile(comment.authorHandle)}
                  >
                    <Avatar
                      kind="user"
                      name={displayName}
                      handle={comment.authorHandle}
                      avatarUrl={profile?.avatarUrl}
                      theme={theme}
                      size="sm"
                      isSelf={isOwn}
                    />
                    <span className="comment-author-name">{displayName}</span>
                    <span className="author-handle">@{comment.authorHandle}</span>
                  </button>
                  <span className="note-time">{formatDateTime(comment.createdAt)}</span>
                </div>

                <CommentText text={comment.text} />

                {isOwn && comment.path && (
                  <div className="note-meta comment-footer-actions">
                    {confirmDeleteId === comment.id ? (
                      <div className="confirm-inline">
                        <span className="confirm-text">Smazat komentář z GitHubu?</span>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          disabled={deletingId === comment.id}
                          onClick={() => void handleDelete(comment)}
                        >
                          {deletingId === comment.id ? 'Mažu…' : 'Potvrdit'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Zrušit
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="text-action"
                        onClick={() => setConfirmDeleteId(comment.id)}
                      >
                        Smazat
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="comments-empty">Zatím žádné komentáře. Buďte první.</p>
      )}

      {error && <div className="inline-error-box">{error}</div>}

      {!canWrite ? (
        <div className="comment-setup-notice">
          <span>
            Pro přidání veřejného komentáře je potřeba GitHub PAT (
            <code>Contents: Read and write</code>) a nastavený <code>@handle</code>.
          </span>
          <div className="comment-setup-actions">
            <button type="button" className="btn btn-sm" onClick={onOpenSettings}>
              Nastavení PAT
            </button>
            <button type="button" className="btn btn-sm" onClick={onOpenMyProfile}>
              Můj profil
            </button>
          </div>
        </div>
      ) : (
        <form className="note-form" onSubmit={handleSubmit}>
          <textarea
            className="note-textarea"
            rows={2}
            placeholder="Napište veřejný komentář pro spolužáky (podporuje Markdown i LaTeX)…"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={submitting}
            aria-label="Přidat veřejný komentář"
          />
          <div className="note-form-footer">
            <span className="note-hint">
              Veřejný komentář v repozitáři · Ctrl+Enter pro odeslání
            </span>
            <button
              type="submit"
              className="btn btn-sm btn-primary"
              disabled={!draft.trim() || submitting}
            >
              {submitting ? 'Odesílám…' : 'Odeslat komentář'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
