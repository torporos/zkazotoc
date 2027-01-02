import { useMemo, useState } from 'react';
import type {
  ItemProgress,
  LocalProfileSettings,
  PublicComment,
  StoredDeck,
  ThemeMode,
  UserPost,
  UserProfile,
} from '../types';
import { computeSubjectStats } from '../utils/feed';
import { formatCzechPlural } from '../utils/format';
import { Avatar } from './Avatar';

interface ProfilesDirectoryProps {
  initialTab?: 'subjects' | 'users';
  decks: StoredDeck[];
  profiles: UserProfile[];
  currentProfile: LocalProfileSettings;
  posts: UserPost[];
  progressMap: Record<string, ItemProgress>;
  commentsMap: Record<string, PublicComment[]>;
  unfollowedUsers: Set<string>;
  theme: ThemeMode;
  onToggleDeck: (deckId: string, enabled: boolean) => void;
  onToggleUserFollow: (handle: string, follow: boolean) => void;
  onOpenSubjectProfile: (deckId: string) => void;
  onOpenUserProfile: (handle: string) => void;
}

export function ProfilesDirectory({
  initialTab = 'subjects',
  decks,
  profiles,
  currentProfile,
  posts,
  progressMap,
  commentsMap,
  unfollowedUsers,
  theme,
  onToggleDeck,
  onToggleUserFollow,
  onOpenSubjectProfile,
  onOpenUserProfile,
}: ProfilesDirectoryProps) {
  const [tab, setTab] = useState<'subjects' | 'users'>(initialTab);
  const [query, setQuery] = useState('');

  const normalizedQuery = query.trim().toLowerCase();

  const subjectRows = useMemo(() => {
    return decks
      .map((deck) => ({
        deck,
        stats: computeSubjectStats(deck, progressMap, commentsMap, posts),
      }))
      .filter(({ deck }) => {
        if (!normalizedQuery) return true;
        return (
          deck.title.toLowerCase().includes(normalizedQuery) ||
          deck.slug.toLowerCase().includes(normalizedQuery)
        );
      });
  }, [decks, progressMap, commentsMap, posts, normalizedQuery]);

  // Combine synced profiles with any authors seen in posts/comments or current local profile
  const allUsers = useMemo(() => {
    const map = new Map<string, UserProfile>();
    for (const p of profiles) map.set(p.handle, p);

    if (currentProfile.handle && !map.has(currentProfile.handle)) {
      map.set(currentProfile.handle, {
        handle: currentProfile.handle,
        displayName: currentProfile.displayName || `@${currentProfile.handle}`,
        bio: currentProfile.bio,
        avatarUrl: currentProfile.avatarUrl,
        githubLogin: currentProfile.githubLogin,
        updatedAt: Date.now(),
      });
    }

    for (const post of posts) {
      if (!map.has(post.authorHandle)) {
        map.set(post.authorHandle, {
          handle: post.authorHandle,
          displayName: post.authorName,
          bio: '',
          updatedAt: post.createdAt,
        });
      }
    }

    for (const list of Object.values(commentsMap)) {
      for (const c of list) {
        if (!map.has(c.authorHandle)) {
          map.set(c.authorHandle, {
            handle: c.authorHandle,
            displayName: c.authorName,
            bio: '',
            updatedAt: c.createdAt,
          });
        }
      }
    }

    const postCountByAuthor = new Map<string, number>();
    for (const post of posts) {
      postCountByAuthor.set(post.authorHandle, (postCountByAuthor.get(post.authorHandle) ?? 0) + 1);
    }

    const commentCountByAuthor = new Map<string, number>();
    for (const list of Object.values(commentsMap)) {
      for (const c of list) {
        commentCountByAuthor.set(c.authorHandle, (commentCountByAuthor.get(c.authorHandle) ?? 0) + 1);
      }
    }

    return Array.from(map.values())
      .filter((u) => {
        if (!normalizedQuery) return true;
        return (
          u.displayName.toLowerCase().includes(normalizedQuery) ||
          u.handle.toLowerCase().includes(normalizedQuery) ||
          u.bio.toLowerCase().includes(normalizedQuery)
        );
      })
      .sort((a, b) => a.displayName.localeCompare(b.displayName, 'cs'))
      .map((user) => ({
        user,
        postCount: postCountByAuthor.get(user.handle) ?? 0,
        commentCount: commentCountByAuthor.get(user.handle) ?? 0,
      }));
  }, [profiles, currentProfile, posts, commentsMap, normalizedQuery]);

  const allStats = useMemo(
    () => decks.map((deck) => computeSubjectStats(deck, progressMap, commentsMap, posts)),
    [decks, progressMap, commentsMap, posts]
  );

  const totalItems = allStats.reduce((sum, s) => sum + s.totalItems, 0);
  const completedItems = allStats.reduce((sum, s) => sum + s.completedItems, 0);
  const answeredQuizzes = allStats.reduce((sum, s) => sum + s.answeredQuizzes, 0);
  const correctQuizzes = allStats.reduce((sum, s) => sum + s.correctQuizzes, 0);
  const followedSubjectsCount = decks.filter((d) => d.enabled).length;

  return (
    <section className="directory-view" aria-label="Profily předmětů a spolužáků">
      <div className="view-heading-bar">
        <div>
          <h1 className="view-title">Profily a sledování</h1>
          <p className="view-subtitle">
            Předměty i spolužáci fungují jako účty. Sledujte ty, které chcete vidět ve svém feedu.
          </p>
        </div>
      </div>

      <div className="stats-summary-bar">
        <div>
          <span className="stat-label">Sledované předměty</span>
          <span className="stat-value">
            {followedSubjectsCount} / {decks.length}
          </span>
        </div>
        <div>
          <span className="stat-label">Celkový postup</span>
          <span className="stat-value">
            {completedItems} / {totalItems} (
            {totalItems > 0 ? Math.round((completedItems / totalItems) * 100) : 0} %)
          </span>
        </div>
        {answeredQuizzes > 0 && (
          <div>
            <span className="stat-label">Úspěšnost kvízů</span>
            <span className="stat-value">
              {Math.round((correctQuizzes / answeredQuizzes) * 100)} % ({correctQuizzes}/
              {answeredQuizzes})
            </span>
          </div>
        )}
      </div>

      <div className="directory-toolbar">
        <div className="segmented-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'subjects'}
            className={`segmented-tab${tab === 'subjects' ? ' is-active' : ''}`}
            onClick={() => setTab('subjects')}
          >
            Předměty ({decks.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'users'}
            className={`segmented-tab${tab === 'users' ? ' is-active' : ''}`}
            onClick={() => setTab('users')}
          >
            Spolužáci ({allUsers.length})
          </button>
        </div>

        <input
          type="search"
          className="text-input directory-search"
          placeholder="Hledat podle názvu nebo @handle…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {tab === 'subjects' ? (
        subjectRows.length === 0 ? (
          <div className="empty-state">Žádné předměty neodpovídají hledání.</div>
        ) : (
          <ul className="directory-list">
            {subjectRows.map(({ deck, stats }) => {
              const pct =
                stats.totalItems > 0
                  ? Math.round((stats.completedItems / stats.totalItems) * 100)
                  : 0;
              return (
                <li key={deck.id} className="account-card">
                  <div className="account-card-top">
                    <button
                      type="button"
                      className="post-author-btn"
                      onClick={() => onOpenSubjectProfile(deck.id)}
                    >
                      <Avatar
                        kind="subject"
                        name={deck.title}
                        handle={deck.slug}
                        theme={theme}
                        size="md"
                      />
                      <span className="post-author-meta">
                        <span className="post-author-name">
                          {deck.title}
                          {deck.isSample && <span className="subject-tag">Ukázka</span>}
                        </span>
                        <span className="post-author-sub">
                          <span className="author-handle">@{deck.slug}</span>
                        </span>
                      </span>
                    </button>

                    <button
                      type="button"
                      className={`btn btn-sm${deck.enabled ? ' btn-active' : ' btn-primary'}`}
                      onClick={() => onToggleDeck(deck.id, !deck.enabled)}
                    >
                      {deck.enabled ? 'Sleduji ✓' : 'Sledovat'}
                    </button>
                  </div>

                  <div className="progress-track" aria-hidden="true">
                    <div className="progress-fill" style={{ width: `${pct}%` }} />
                  </div>

                  <div className="subject-stats-grid">
                    <span>
                      Postup: {stats.completedItems}/{stats.totalItems} ({pct} %)
                    </span>
                    {stats.accuracyPercent !== null && (
                      <span>Úspěšnost kvízů: {stats.accuracyPercent} %</span>
                    )}
                    {stats.postCount > 0 && (
                      <span>
                        {formatCzechPlural(stats.postCount, 'příspěvek', 'příspěvky', 'příspěvků')}
                      </span>
                    )}
                    {stats.commentCount > 0 && (
                      <span>
                        {formatCzechPlural(
                          stats.commentCount,
                          'komentář',
                          'komentáře',
                          'komentářů'
                        )}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )
      ) : allUsers.length === 0 ? (
        <div className="empty-state">
          <p>Zatím zde nejsou žádné profily spolužáků.</p>
          <p className="field-hint">
            Nastavte si vlastní profil v sekci Můj profil nebo spusťte Synchronizaci.
          </p>
        </div>
      ) : (
        <ul className="directory-list">
          {allUsers.map(({ user, postCount, commentCount }) => {
            const isSelf =
              Boolean(currentProfile.handle) && user.handle === currentProfile.handle;
            const isFollowing = !unfollowedUsers.has(user.handle);
            return (
              <li key={user.handle} className="account-card">
                <div className="account-card-top">
                  <button
                    type="button"
                    className="post-author-btn"
                    onClick={() => onOpenUserProfile(user.handle)}
                  >
                    <Avatar
                      kind="user"
                      name={user.displayName}
                      handle={user.handle}
                      avatarUrl={user.avatarUrl}
                      theme={theme}
                      size="md"
                      isSelf={isSelf}
                    />
                    <span className="post-author-meta">
                      <span className="post-author-name">
                        {user.displayName}
                        {isSelf && <span className="subject-tag">Vy</span>}
                      </span>
                      <span className="post-author-sub">
                        <span className="author-handle">@{user.handle}</span>
                      </span>
                    </span>
                  </button>

                  {isSelf ? (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onOpenUserProfile(user.handle)}
                    >
                      Upravit profil
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={`btn btn-sm${isFollowing ? ' btn-active' : ' btn-primary'}`}
                      onClick={() => onToggleUserFollow(user.handle, !isFollowing)}
                    >
                      {isFollowing ? 'Sleduji ✓' : 'Sledovat'}
                    </button>
                  )}
                </div>

                {user.bio && <p className="account-bio">{user.bio}</p>}

                <div className="subject-stats-grid">
                  <span>
                    {formatCzechPlural(postCount, 'příspěvek', 'příspěvky', 'příspěvků')}
                  </span>
                  <span>
                    {formatCzechPlural(commentCount, 'komentář', 'komentáře', 'komentářů')}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
