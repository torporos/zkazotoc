import { useEffect, useMemo, useRef, useState } from 'react';
import type { FeedEntry, ItemNote, ItemProgress, SegmentItem } from '../types';
import { renderStudyMarkdown } from '../utils/markdown';
import { CachedImage } from './CachedImage';
import { ItemNotes } from './ItemNotes';

interface SegmentCardProps {
  entry: FeedEntry;
  item: SegmentItem;
  progress?: ItemProgress;
  notes: ItemNote[];
  autoMarkOnScroll: boolean;
  onToggleRead: (deckId: string, itemId: string, read: boolean) => void;
  onAddNote: (deckId: string, itemId: string, text: string) => Promise<void>;
  onUpdateNote: (noteId: string, text: string) => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
  onOpenLightbox: (url: string, alt: string, caption?: string) => void;
}

export function SegmentCard({
  entry,
  item,
  progress,
  notes,
  autoMarkOnScroll,
  onToggleRead,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
  onOpenLightbox,
}: SegmentCardProps) {
  const isRead = Boolean(progress?.read);
  const [notesOpen, setNotesOpen] = useState(false);
  const articleRef = useRef<HTMLElement | null>(null);
  const hasEnteredRef = useRef(false);

  const bodyHtml = useMemo(() => renderStudyMarkdown(item.body), [item.body]);

  useEffect(() => {
    if (!autoMarkOnScroll || isRead) return;
    const el = articleRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const obsEntry of entries) {
          if (obsEntry.isIntersecting) {
            hasEnteredRef.current = true;
          } else if (hasEnteredRef.current && obsEntry.boundingClientRect.bottom < 80) {
            onToggleRead(entry.deckId, item.id, true);
            observer.disconnect();
          }
        }
      },
      { threshold: 0.1 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [autoMarkOnScroll, isRead, entry.deckId, item.id, onToggleRead]);

  return (
    <article
      ref={articleRef}
      id={`feed-item-${entry.key}`}
      data-unread={!isRead ? 'true' : 'false'}
      className={`feed-item segment-item${isRead ? ' is-read' : ''}`}
    >
      <header className="item-meta">
        <span className="item-subject">{entry.deckTitle}</span>
        <span className="item-index">
          § {entry.indexInDeck} / {entry.totalInDeck}
        </span>
      </header>

      {item.heading && <h2 className="item-heading">{item.heading}</h2>}

      <div className="item-body" dangerouslySetInnerHTML={{ __html: bodyHtml }} />

      {item.image && (
        <CachedImage
          deckId={entry.deckId}
          image={item.image}
          onOpenLightbox={onOpenLightbox}
        />
      )}

      <footer className="item-footer">
        <button
          type="button"
          className={`btn btn-sm${isRead ? ' btn-active' : ''}`}
          onClick={() => onToggleRead(entry.deckId, item.id, !isRead)}
          aria-pressed={isRead}
        >
          {isRead ? '✓ Přečteno' : 'Označit přečtené'}
        </button>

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
