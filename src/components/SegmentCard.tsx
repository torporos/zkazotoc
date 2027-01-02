import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  FeedEntry,
  ItemProgress,
  PublicComment,
  SegmentItem,
  ThemeMode,
  UserProfile,
} from '../types';
import { renderStudyMarkdown } from '../utils/markdown';
import { Avatar } from './Avatar';
import { CachedImage } from './CachedImage';
import { CommentsSection } from './CommentsSection';

interface SegmentCardProps {
  entry: FeedEntry;
  item: SegmentItem;
  progress?: ItemProgress;
  comments: PublicComment[];
  profilesByHandle: Map<string, UserProfile>;
  currentUserHandle: string;
  canWrite: boolean;
  theme: ThemeMode;
  autoMarkOnScroll: boolean;
  onToggleRead: (deckId: string, itemId: string, read: boolean) => void;
  onAddComment: (entry: FeedEntry, text: string) => Promise<void>;
  onDeleteComment: (comment: PublicComment) => Promise<void>;
  onOpenSubjectProfile: (deckId: string) => void;
  onOpenUserProfile: (handle: string) => void;
  onOpenSettings: () => void;
  onOpenMyProfile: () => void;
  onOpenLightbox: (url: string, alt: string, caption?: string) => void;
}

export function SegmentCard({
  entry,
  item,
  progress,
  comments,
  profilesByHandle,
  currentUserHandle,
  canWrite,
  theme,
  autoMarkOnScroll,
  onToggleRead,
  onAddComment,
  onDeleteComment,
  onOpenSubjectProfile,
  onOpenUserProfile,
  onOpenSettings,
  onOpenMyProfile,
  onOpenLightbox,
}: SegmentCardProps) {
  const isRead = Boolean(progress?.read);
  const [commentsOpen, setCommentsOpen] = useState(false);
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
              <span>Předmět</span>
            </span>
          </span>
        </button>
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
