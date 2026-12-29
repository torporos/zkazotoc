import { useMemo, useState } from 'react';
import type { FeedEntry, ItemNote, ItemProgress, QuizItem } from '../types';
import { renderStudyMarkdown } from '../utils/markdown';
import { CachedImage } from './CachedImage';
import { ItemNotes } from './ItemNotes';

interface QuizCardProps {
  entry: FeedEntry;
  item: QuizItem;
  progress?: ItemProgress;
  notes: ItemNote[];
  onAnswerQuiz: (deckId: string, itemId: string, optionIndex: number, isCorrect: boolean) => void;
  onRetryQuiz: (deckId: string, itemId: string) => void;
  onAddNote: (deckId: string, itemId: string, text: string) => Promise<void>;
  onUpdateNote: (noteId: string, text: string) => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
  onOpenLightbox: (url: string, alt: string, caption?: string) => void;
}

const OPTION_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function QuizCard({
  entry,
  item,
  progress,
  notes,
  onAnswerQuiz,
  onRetryQuiz,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
  onOpenLightbox,
}: QuizCardProps) {
  const [notesOpen, setNotesOpen] = useState(false);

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
      <header className="item-meta">
        <span className="item-subject">{entry.deckTitle}</span>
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
          <div className="quiz-verdict">
            {isCorrect ? 'Správně.' : 'Špatně.'}
          </div>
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
          className={`btn btn-sm${notesOpen || notes.length > 0 ? ' btn-subtle-active' : ''}`}
          onClick={() => setNotesOpen((v) => !v)}
          aria-expanded={notesOpen}
        >
          {notes.length > 0 ? `Poznámky (${notes.length})` : 'Poznámky'}
        </button>
      </footer>

      {notesOpen && (
        <ItemNotes
          notes={notes}
          onAddNote={(text) => onAddNote(entry.deckId, item.id, text)}
          onUpdateNote={onUpdateNote}
          onDeleteNote={onDeleteNote}
        />
      )}
    </article>
  );
}
