import { useMemo, useState } from 'react';
import type {
  FeedEntry,
  ItemProgress,
  PublicComment,
  QuizItem,
  ThemeMode,
  UserProfile,
} from '../types';
import { renderStudyMarkdown } from '../utils/markdown';
import { Avatar } from './Avatar';
import { CachedImage } from './CachedImage';
import { CommentsSection } from './CommentsSection';

interface QuizCardProps {
  entry: FeedEntry;
  item: QuizItem;
  progress?: ItemProgress;
  comments: PublicComment[];
  profilesByHandle: Map<string, UserProfile>;
  currentUserHandle: string;
  canWrite: boolean;
  theme: ThemeMode;
  onAnswerQuiz: (deckId: string, itemId: string, optionIndex: number, isCorrect: boolean) => void;
  onRetryQuiz: (deckId: string, itemId: string) => void;
  onAddComment: (entry: FeedEntry, text: string) => Promise<void>;
  onDeleteComment: (comment: PublicComment) => Promise<void>;
  onOpenSubjectProfile: (deckId: string) => void;
  onOpenUserProfile: (handle: string) => void;
  onOpenSettings: () => void;
  onOpenMyProfile: () => void;
  onOpenLightbox: (url: string, alt: string, caption?: string) => void;
}

const OPTION_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function QuizCard({
  entry,
  item,
  progress,
  comments,
  profilesByHandle,
  currentUserHandle,
  canWrite,
  theme,
  onAnswerQuiz,
  onRetryQuiz,
  onAddComment,
  onDeleteComment,
  onOpenSubjectProfile,
  onOpenUserProfile,
  onOpenSettings,
  onOpenMyProfile,
  onOpenLightbox,
}: QuizCardProps) {
  const [commentsOpen, setCommentsOpen] = useState(false);

  const selectedOption = progress?.selectedOption;
  const isAnswered = typeof selectedOption === 'number';
  const isCorrect = isAnswered && selectedOption === item.correctIndex;
  const isRead = Boolean(progress?.read);

  const questionHtml = useMemo(() => renderStudyMarkdown(item.question), [item.question]);
  const explanationHtml = useMemo(() => renderStudyMarkdown(item.explanation), [item.explanation]);
  const optionHtmls = useMemo(
    () => item.options.map((opt) => renderStudyMarkdown(opt)),
    [item.options]
  );

  return (
    <article
      id={`feed-item-${entry.key}`}
      data-unread={!isRead ? 'true' : 'false'}
      className={`feed-item quiz-item${isRead ? ' is-read' : ''}`}
    >
      <header className="post-header">
        <button
          type="button"
          className="post-author-btn"
          onClick={() => onOpenSubjectProfile(entry.deckId)}
        >
          <Avatar
            kind="subject"
            name={entry.deckTitle}
            handle={entry.deckSlug}
            theme={theme}
            size="md"
          />
          <span className="post-author-meta">
            <span className="post-author-name">{entry.deckTitle}</span>
            <span className="post-author-sub">
              <span className="author-handle">@{entry.deckSlug}</span>
              <span className="meta-dot">·</span>
              <span>Kvíz</span>
            </span>
          </span>
        </button>
        <span className="item-index">
          Otázka · {entry.indexInDeck} / {entry.totalInDeck}
        </span>
      </header>

      {item.heading && <h2 className="item-heading">{item.heading}</h2>}

      <div className="quiz-question" dangerouslySetInnerHTML={{ __html: questionHtml }} />

      {item.image && (
        <CachedImage
          deckId={entry.deckId}
          image={item.image}
          onOpenLightbox={onOpenLightbox}
        />
      )}

      <div className="quiz-options" role="group" aria-label="Možnosti odpovědi">
        {item.options.map((_opt, idx) => {
          let stateClass = '';
          if (isAnswered) {
            if (idx === item.correctIndex) {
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
              onClick={() => onAnswerQuiz(entry.deckId, item.id, idx, idx === item.correctIndex)}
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
          {item.explanation && (
            <div
              className="quiz-explanation-body"
              dangerouslySetInnerHTML={{ __html: explanationHtml }}
            />
          )}
        </div>
      )}

      <footer className="item-footer">
        {isAnswered ? (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onRetryQuiz(entry.deckId, item.id)}
          >
            Zkusit znovu
          </button>
        ) : (
          <span className="item-status-hint">Vyberte odpověď</span>
        )}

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
          onAddComment={(text) => onAddComment(entry, text)}
          onDeleteComment={onDeleteComment}
          onOpenUserProfile={onOpenUserProfile}
          onOpenSettings={onOpenSettings}
          onOpenMyProfile={onOpenMyProfile}
        />
      )}
    </article>
  );
}
