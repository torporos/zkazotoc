import { useMemo, useState } from 'react';
import type { ItemProgress, PublicComment, ThemeMode, UserPost, UserProfile } from '../types';
import { makePostImageScope, makePostKey } from '../storage/db';
import { formatRelativeTime } from '../utils/format';
import { renderStudyMarkdown } from '../utils/markdown';
import { Avatar } from './Avatar';
import { CachedImage } from './CachedImage';
import { CommentsSection } from './CommentsSection';

interface UserPostCardProps {
  post: UserPost;
  deckTitle?: string;
  progress?: ItemProgress;
  comments: PublicComment[];
  profilesByHandle: Map<string, UserProfile>;
  currentUserHandle: string;
  canWrite: boolean;
  theme: ThemeMode;
  onToggleRead: (post: UserPost, read: boolean) => void;
  onAnswerQuiz: (post: UserPost, optionIndex: number, isCorrect: boolean) => void;
  onRetryQuiz: (post: UserPost) => void;
  onAddComment: (post: UserPost, text: string) => Promise<void>;
  onDeleteComment: (comment: PublicComment) => Promise<void>;
  onDeletePost: (post: UserPost) => Promise<void>;
  onOpenUserProfile: (handle: string) => void;
  onOpenSubjectProfile: (deckId: string) => void;
  onOpenSettings: () => void;
  onOpenMyProfile: () => void;
  onOpenLightbox: (url: string, alt: string, caption?: string) => void;
}

const OPTION_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function UserPostCard({
  post,
  deckTitle,
  progress,
  comments,
  profilesByHandle,
  currentUserHandle,
  canWrite,
  theme,
  onToggleRead,
  onAnswerQuiz,
  onRetryQuiz,
  onAddComment,
  onDeleteComment,
  onDeletePost,
  onOpenUserProfile,
  onOpenSubjectProfile,
  onOpenSettings,
  onOpenMyProfile,
  onOpenLightbox,
}: UserPostCardProps) {
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const profile = profilesByHandle.get(post.authorHandle);
  const displayName = profile?.displayName || post.authorName;
  const isOwn = Boolean(currentUserHandle) && post.authorHandle === currentUserHandle;
  const isRead = Boolean(progress?.read);
  const postKey = makePostKey(post.id);
  const imageScope = makePostImageScope(post);

  const bodyHtml = useMemo(() => renderStudyMarkdown(post.body || ''), [post.body]);
  const questionHtml = useMemo(() => renderStudyMarkdown(post.question || ''), [post.question]);
  const explanationHtml = useMemo(
    () => renderStudyMarkdown(post.explanation || ''),
    [post.explanation]
  );
  const optionHtmls = useMemo(
    () => (post.options ?? []).map((opt) => renderStudyMarkdown(opt)),
    [post.options]
  );

  const selectedOption = progress?.selectedOption;
  const isAnswered = post.type === 'quiz' && typeof selectedOption === 'number';
  const isCorrect =
    post.type === 'quiz' && isAnswered && selectedOption === (post.correctIndex ?? 0);

  const handleDelete = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      await onDeletePost(post);
      setConfirmDelete(false);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Smazání příspěvku selhalo.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <article
      id={`feed-item-${postKey}`}
      data-unread={!isRead ? 'true' : 'false'}
      className={`feed-item user-post-card${isRead ? ' is-read' : ''}`}
    >
      <header className="post-header">
        <button
          type="button"
          className="post-author-btn"
          onClick={() => onOpenUserProfile(post.authorHandle)}
        >
          <Avatar
            kind="user"
            name={displayName}
            handle={post.authorHandle}
            avatarUrl={profile?.avatarUrl}
            theme={theme}
            size="md"
            isSelf={isOwn}
          />
          <span className="post-author-meta">
            <span className="post-author-name">{displayName}</span>
            <span className="post-author-sub">
              <span className="author-handle">@{post.authorHandle}</span>
              <span className="meta-dot">·</span>
              <span>{formatRelativeTime(post.createdAt)}</span>
            </span>
          </span>
        </button>

        <div className="post-header-badges">
          <span className="post-type-badge">
            {post.type === 'quiz' ? 'Kvíz spolužáka' : 'Příspěvek'}
          </span>
          {post.deckId && deckTitle && (
            <button
              type="button"
              className="post-subject-link"
              onClick={() => onOpenSubjectProfile(post.deckId!)}
              title={`Otevřít profil předmětu ${deckTitle}`}
            >
              {deckTitle}
            </button>
          )}
        </div>
      </header>

      {post.heading && <h2 className="item-heading">{post.heading}</h2>}

      {post.type === 'segment' ? (
        <div className="item-body" dangerouslySetInnerHTML={{ __html: bodyHtml }} />
      ) : (
        <>
          <div className="quiz-question" dangerouslySetInnerHTML={{ __html: questionHtml }} />
          {post.image && (
            <CachedImage
              deckId={imageScope}
              image={post.image}
              onOpenLightbox={onOpenLightbox}
            />
          )}
          <div className="quiz-options" role="group" aria-label="Možnosti odpovědi">
            {(post.options ?? []).map((_opt, idx) => {
              let stateClass = '';
              if (isAnswered) {
                if (idx === (post.correctIndex ?? 0)) {
                  stateClass = ' is-correct';
                } else if (idx === selectedOption) {
                  stateClass = ' is-incorrect';
                } else {
                  stateClass = ' is-dimmed';
                }
              }
              return (
                <button
                  key={idx}
                  type="button"
                  className={`quiz-option${stateClass}`}
                  disabled={isAnswered}
                  onClick={() => onAnswerQuiz(post, idx, idx === (post.correctIndex ?? 0))}
                >
                  <span className="quiz-option-letter">{OPTION_LETTERS[idx] ?? idx + 1}.</span>
                  <span
                    className="quiz-option-text"
                    dangerouslySetInnerHTML={{ __html: optionHtmls[idx] }}
                  />
                </button>
              );
            })}
          </div>
          {isAnswered && (
            <div className={`quiz-explanation${isCorrect ? ' is-correct' : ' is-incorrect'}`}>
              <div className="quiz-verdict">{isCorrect ? 'Správně.' : 'Špatně.'}</div>
              {post.explanation && (
                <div
                  className="quiz-explanation-body"
                  dangerouslySetInnerHTML={{ __html: explanationHtml }}
                />
              )}
            </div>
          )}
        </>
      )}

      {post.type === 'segment' && post.image && (
        <CachedImage
          deckId={imageScope}
          image={post.image}
          onOpenLightbox={onOpenLightbox}
        />
      )}

      {deleteError && <div className="inline-error-box">{deleteError}</div>}

      <footer className="item-footer">
        <div className="item-footer-left">
          {post.type === 'segment' ? (
            <button
              type="button"
              className={`btn btn-sm${isRead ? ' btn-active' : ''}`}
              onClick={() => onToggleRead(post, !isRead)}
              aria-pressed={isRead}
            >
              {isRead ? '✓ Přečteno' : 'Označit přečtené'}
            </button>
          ) : isAnswered ? (
            <button type="button" className="btn btn-sm" onClick={() => onRetryQuiz(post)}>
              Zkusit znovu
            </button>
          ) : (
            <span className="item-status-hint">Vyberte odpověď</span>
          )}

          {isOwn && post.path && (
            confirmDelete ? (
              <span className="confirm-inline">
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  disabled={deleting}
                  onClick={() => void handleDelete()}
                >
                  {deleting ? 'Mažu…' : 'Potvrdit smazání'}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setConfirmDelete(false)}
                >
                  Zrušit
                </button>
              </span>
            ) : (
              <button
                type="button"
                className="text-action"
                onClick={() => setConfirmDelete(true)}
              >
                Smazat příspěvek
              </button>
            )
          )}
        </div>

        <button
          type="button"
          className={`btn btn-sm${commentsOpen || comments.length > 0 ? ' btn-subtle-active' : ''}`}
          onClick={() => setCommentsOpen((v) => !v)}
          aria-expanded={commentsOpen}
        >
          {comments.length > 0 ? `Komentáře (${comments.length})` : 'Komentáře'}
        </button>
      </footer>

      {commentsOpen && (
        <CommentsSection
          comments={comments}
          profilesByHandle={profilesByHandle}
          currentUserHandle={currentUserHandle}
          canWrite={canWrite}
          theme={theme}
          onAddComment={(text) => onAddComment(post, text)}
          onDeleteComment={onDeleteComment}
          onOpenUserProfile={onOpenUserProfile}
          onOpenSettings={onOpenSettings}
          onOpenMyProfile={onOpenMyProfile}
        />
      )}
    </article>
  );
}
