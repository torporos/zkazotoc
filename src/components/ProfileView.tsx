import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type {
  FeedEntry,
  ItemProgress,
  LocalProfileSettings,
  PublicComment,
  StoredDeck,
  ThemeMode,
  UserPost,
  UserProfile,
} from '../types';
import { makeItemKey, makePostKey } from '../storage/db';
import { computeSubjectStats } from '../utils/feed';
import { formatCzechPlural, sanitizeHandle } from '../utils/format';
import { fetchGitHubUser } from '../sync/githubSync';
import { Avatar } from './Avatar';
import { SegmentCard } from './SegmentCard';
import { QuizCard } from './QuizCard';
import { UserPostCard } from './UserPostCard';

interface SubjectProfileViewProps {
  deck: StoredDeck;
  posts: UserPost[];
  progressMap: Record<string, ItemProgress>;
  commentsMap: Record<string, PublicComment[]>;
  profilesByHandle: Map<string, UserProfile>;
  currentUserHandle: string;
  canWrite: boolean;
  theme: ThemeMode;
  autoMarkOnScroll: boolean;
  onBack: () => void;
  onToggleDeck: (deckId: string, enabled: boolean) => void;
  onResetDeck: (deckId: string) => void;
  onComposeForDeck: (deckId: string) => void;
  onToggleRead: (deckId: string, itemId: string, read: boolean) => void;
  onAnswerQuiz: (deckId: string, itemId: string, optionIndex: number, isCorrect: boolean) => void;
  onRetryQuiz: (deckId: string, itemId: string) => void;
  onTogglePostRead: (post: UserPost, read: boolean) => void;
  onAnswerPostQuiz: (post: UserPost, optionIndex: number, isCorrect: boolean) => void;
  onRetryPostQuiz: (post: UserPost) => void;
  onAddCommentForEntry: (entry: FeedEntry, text: string) => Promise<void>;
  onAddCommentForPost: (post: UserPost, text: string) => Promise<void>;
  onDeleteComment: (comment: PublicComment) => Promise<void>;
  onDeletePost: (post: UserPost) => Promise<void>;
  onOpenSubjectProfile: (deckId: string) => void;
  onOpenUserProfile: (handle: string) => void;
  onOpenAccessRequest: () => void;
  onOpenLightbox: (url: string, alt: string, caption?: string) => void;
}

export function SubjectProfileView({
  deck,
  posts,
  progressMap,
  commentsMap,
  profilesByHandle,
  currentUserHandle,
  canWrite,
  theme,
  autoMarkOnScroll,
  onBack,
  onToggleDeck,
  onResetDeck,
  onComposeForDeck,
  onToggleRead,
  onAnswerQuiz,
  onRetryQuiz,
  onTogglePostRead,
  onAnswerPostQuiz,
  onRetryPostQuiz,
  onAddCommentForEntry,
  onAddCommentForPost,
  onDeleteComment,
  onDeletePost,
  onOpenSubjectProfile,
  onOpenUserProfile,
  onOpenAccessRequest,
  onOpenLightbox,
}: SubjectProfileViewProps) {
  const [tab, setTab] = useState<'content' | 'posts'>('content');
  const [confirmReset, setConfirmReset] = useState(false);

  const stats = useMemo(
    () => computeSubjectStats(deck, progressMap, commentsMap, posts),
    [deck, progressMap, commentsMap, posts]
  );

  const deckPosts = useMemo(
    () => posts.filter((p) => p.deckId === deck.id).sort((a, b) => b.createdAt - a.createdAt),
    [posts, deck.id]
  );

  const pct =
    stats.totalItems > 0 ? Math.round((stats.completedItems / stats.totalItems) * 100) : 0;

  return (
    <section className="profile-view" aria-label={`Profil předmětu ${deck.title}`}>
      <button type="button" className="text-action profile-back-btn" onClick={onBack}>
        ← Zpět
      </button>

      <header className="profile-hero">
        <div className="profile-hero-top">
          <Avatar kind="subject" name={deck.title} handle={deck.slug} theme={theme} size="lg" />
          <div className="profile-hero-info">
            <h1 className="profile-name">
              {deck.title}
              {deck.isSample && <span className="subject-tag">Ukázka</span>}
            </h1>
            <div className="author-handle">@{deck.slug}</div>
            <p className="profile-bio">
              Studijní předmět · {formatCzechPlural(stats.totalSegments, 'odstavec', 'odstavce', 'odstavců')} ·{' '}
              {formatCzechPlural(stats.totalQuizzes, 'kvíz', 'kvízy', 'kvízů')} ·{' '}
              {formatCzechPlural(deckPosts.length, 'příspěvek spolužáků', 'příspěvky spolužáků', 'příspěvků spolužáků')}
            </p>
          </div>
        </div>

        <div className="profile-hero-actions">
          <button
            type="button"
            className={`btn btn-sm${deck.enabled ? ' btn-active' : ' btn-primary'}`}
            onClick={() => onToggleDeck(deck.id, !deck.enabled)}
          >
            {deck.enabled ? 'Sleduji ✓' : 'Sledovat'}
          </button>
          {!deck.isSample && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onComposeForDeck(deck.id)}
            >
              + Přidat příspěvek k předmětu
            </button>
          )}
        </div>

        <div className="progress-track" aria-hidden="true">
          <div className="progress-fill" style={{ width: `${pct}%` }} />
        </div>

        <div className="subject-stats-grid profile-stats">
          <span>
            Postup: <strong>{stats.completedItems}/{stats.totalItems}</strong> ({pct} %)
          </span>
          {stats.accuracyPercent !== null && (
            <span>
              Úspěšnost: <strong>{stats.accuracyPercent} %</strong>
            </span>
          )}
          {stats.firstTryPercent !== null && (
            <span>
              Napoprvé: <strong>{stats.firstTryPercent} %</strong>
            </span>
          )}
          <span>
            Komentáře: <strong>{stats.commentCount}</strong>
          </span>
        </div>

        <div className="profile-reset-row">
          {confirmReset ? (
            <div className="confirm-inline">
              <span className="confirm-text">
                Vynulovat lokální postup čtení a kvízů pro tento předmět?
              </span>
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() => {
                  onResetDeck(deck.id);
                  setConfirmReset(false);
                }}
              >
                Potvrdit
              </button>
              <button type="button" className="btn btn-sm" onClick={() => setConfirmReset(false)}>
                Zrušit
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="text-action"
              disabled={stats.completedItems === 0 && stats.answeredQuizzes === 0}
              onClick={() => setConfirmReset(true)}
            >
              Vynulovat postup
            </button>
          )}
        </div>
      </header>

      <div className="segmented-tabs profile-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'content'}
          className={`segmented-tab${tab === 'content' ? ' is-active' : ''}`}
          onClick={() => setTab('content')}
        >
          Studijní obsah ({deck.items.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'posts'}
          className={`segmented-tab${tab === 'posts' ? ' is-active' : ''}`}
          onClick={() => setTab('posts')}
        >
          Příspěvky spolužáků ({deckPosts.length})
        </button>
      </div>

      {tab === 'content' ? (
        <div className="feed-list">
          {deck.items.map((item, idx) => {
            const key = makeItemKey(deck.id, item.id);
            const entry: FeedEntry = {
              kind: 'deck-item',
              key,
              deckId: deck.id,
              deckSlug: deck.slug,
              deckTitle: deck.title,
              item,
              indexInDeck: idx + 1,
              totalInDeck: deck.items.length,
            };
            const prog = progressMap[key];
            const comments = commentsMap[key] ?? [];
            if (item.type === 'segment') {
              return (
                <SegmentCard
                  key={key}
                  entry={entry}
                  item={item}
                  progress={prog}
                  comments={comments}
                  profilesByHandle={profilesByHandle}
                  currentUserHandle={currentUserHandle}
                  canWrite={canWrite}
                  theme={theme}
                  autoMarkOnScroll={autoMarkOnScroll}
                  onToggleRead={onToggleRead}
                  onAddComment={onAddCommentForEntry}
                  onDeleteComment={onDeleteComment}
                  onOpenSubjectProfile={onOpenSubjectProfile}
                  onOpenUserProfile={onOpenUserProfile}
                  onOpenAccessRequest={onOpenAccessRequest}
                  onOpenLightbox={onOpenLightbox}
                />
              );
            }
            return (
              <QuizCard
                key={key}
                entry={entry}
                item={item}
                progress={prog}
                comments={comments}
                profilesByHandle={profilesByHandle}
                currentUserHandle={currentUserHandle}
                canWrite={canWrite}
                theme={theme}
                onAnswerQuiz={onAnswerQuiz}
                onRetryQuiz={onRetryQuiz}
                onAddComment={onAddCommentForEntry}
                onDeleteComment={onDeleteComment}
                onOpenSubjectProfile={onOpenSubjectProfile}
                onOpenUserProfile={onOpenUserProfile}
                onOpenAccessRequest={onOpenAccessRequest}
                onOpenLightbox={onOpenLightbox}
              />
            );
          })}
        </div>
      ) : deckPosts.length === 0 ? (
        <div className="empty-state">
          <p>U tohoto předmětu zatím nejsou žádné příspěvky spolužáků.</p>
          {!deck.isSample && (
            <button type="button" className="btn" onClick={() => onComposeForDeck(deck.id)}>
              Napsat první příspěvek
            </button>
          )}
        </div>
      ) : (
        <div className="feed-list">
          {deckPosts.map((post) => (
            <UserPostCard
              key={post.id}
              post={post}
              deckTitle={deck.title}
              progress={progressMap[makePostKey(post.id)]}
              comments={commentsMap[makePostKey(post.id)] ?? []}
              profilesByHandle={profilesByHandle}
              currentUserHandle={currentUserHandle}
              canWrite={canWrite}
              theme={theme}
              onToggleRead={onTogglePostRead}
              onAnswerQuiz={onAnswerPostQuiz}
              onRetryQuiz={onRetryPostQuiz}
              onAddComment={onAddCommentForPost}
              onDeleteComment={onDeleteComment}
              onDeletePost={onDeletePost}
              onOpenUserProfile={onOpenUserProfile}
              onOpenSubjectProfile={onOpenSubjectProfile}
              onOpenAccessRequest={onOpenAccessRequest}
              onOpenLightbox={onOpenLightbox}
            />
          ))}
        </div>
      )}
    </section>
  );
}

interface UserProfileViewProps {
  handle: string;
  isSelf: boolean;
  profile?: UserProfile;
  localProfile: LocalProfileSettings;
  pat: string;
  decks: StoredDeck[];
  profiles: UserProfile[];
  profilesByHandle: Map<string, UserProfile>;
  posts: UserPost[];
  progressMap: Record<string, ItemProgress>;
  commentsMap: Record<string, PublicComment[]>;
  unfollowedUsers: Set<string>;
  theme: ThemeMode;
  onBack: () => void;
  onToggleUserFollow: (handle: string, follow: boolean) => void;
  onToggleDeck: (deckId: string, enabled: boolean) => void;
  onSaveProfile: (next: LocalProfileSettings, pushToGitHub: boolean) => Promise<void>;
  onOpenCompose: () => void;
  onTogglePostRead: (post: UserPost, read: boolean) => void;
  onAnswerPostQuiz: (post: UserPost, optionIndex: number, isCorrect: boolean) => void;
  onRetryPostQuiz: (post: UserPost) => void;
  onAddCommentForPost: (post: UserPost, text: string) => Promise<void>;
  onDeleteComment: (comment: PublicComment) => Promise<void>;
  onDeletePost: (post: UserPost) => Promise<void>;
  onOpenSubjectProfile: (deckId: string) => void;
  onOpenUserProfile: (handle: string) => void;
  onOpenAccessRequest: () => void;
  onOpenLightbox: (url: string, alt: string, caption?: string) => void;
}

export function UserProfileView({
  handle,
  isSelf,
  profile,
  localProfile,
  pat,
  decks,
  profiles,
  profilesByHandle,
  posts,
  progressMap,
  commentsMap,
  unfollowedUsers,
  theme,
  onBack,
  onToggleUserFollow,
  onToggleDeck,
  onSaveProfile,
  onOpenCompose,
  onTogglePostRead,
  onAnswerPostQuiz,
  onRetryPostQuiz,
  onAddCommentForPost,
  onDeleteComment,
  onDeletePost,
  onOpenSubjectProfile,
  onOpenUserProfile,
  onOpenAccessRequest,
  onOpenLightbox,
}: UserProfileViewProps) {
  const [tab, setTab] = useState<'posts' | 'following'>('posts');
  const [editing, setEditing] = useState(isSelf && !localProfile.handle);
  const [formHandle, setFormHandle] = useState(localProfile.handle);
  const [handleManuallyEdited, setHandleManuallyEdited] = useState(Boolean(localProfile.handle));
  const [formName, setFormName] = useState(localProfile.displayName);
  const [formBio, setFormBio] = useState(localProfile.bio);
  const [formAvatarUrl, setFormAvatarUrl] = useState(localProfile.avatarUrl ?? '');
  const [formGithubLogin, setFormGithubLogin] = useState(localProfile.githubLogin ?? '');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setFormHandle(localProfile.handle);
    setFormName(localProfile.displayName);
    setFormBio(localProfile.bio);
    setFormAvatarUrl(localProfile.avatarUrl ?? '');
    setFormGithubLogin(localProfile.githubLogin ?? '');
  }, [localProfile]);

  useEffect(() => {
    if (isSelf && !localProfile.handle) {
      setEditing(true);
    }
  }, [isSelf, localProfile.handle]);

  const effectiveHandle = isSelf ? localProfile.handle : handle;
  const displayName = isSelf
    ? localProfile.displayName || (localProfile.handle ? `@${localProfile.handle}` : 'Nový profil')
    : profile?.displayName || `@${handle}`;
  const bio = isSelf ? localProfile.bio : profile?.bio || '';
  const avatarUrl = isSelf ? localProfile.avatarUrl : profile?.avatarUrl;
  const githubLogin = isSelf ? localProfile.githubLogin : profile?.githubLogin;

  const userPosts = useMemo(
    () =>
      effectiveHandle
        ? posts
            .filter((p) => p.authorHandle === effectiveHandle)
            .sort((a, b) => b.createdAt - a.createdAt)
        : [],
    [posts, effectiveHandle]
  );

  const userCommentCount = useMemo(() => {
    if (!effectiveHandle) return 0;
    let total = 0;
    for (const list of Object.values(commentsMap)) {
      for (const c of list) {
        if (c.authorHandle === effectiveHandle) total++;
      }
    }
    return total;
  }, [commentsMap, effectiveHandle]);

  const followedDecks = useMemo(() => decks.filter((d) => d.enabled), [decks]);
  const followedClassmates = useMemo(
    () =>
      profiles.filter((p) => p.handle !== localProfile.handle && !unfollowedUsers.has(p.handle)),
    [profiles, localProfile.handle, unfollowedUsers]
  );
  const deckById = useMemo(() => new Map(decks.map((d) => [d.id, d])), [decks]);

  const isFollowing = !unfollowedUsers.has(handle);
  const canWrite = Boolean(pat.trim()) && Boolean(localProfile.handle.trim());

  const handleLoadFromGitHub = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const gh = await fetchGitHubUser(pat);
      setFormHandle((prev) => prev || sanitizeHandle(gh.login));
      setFormName(gh.name || gh.login);
      setFormBio((prev) => prev || gh.bio || '');
      setFormAvatarUrl(gh.avatarUrl || '');
      setFormGithubLogin(gh.login);
      setStatusMsg(`Údaje načteny z GitHub účtu @${gh.login}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Nepodařilo se načíst GitHub profil.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSubmit = async (e: FormEvent, pushToGitHub: boolean) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    const cleanHandle = sanitizeHandle(formHandle);
    if (!cleanHandle) {
      setErrorMsg('Vyplňte prosím platný @handle (písmena bez diakritiky, číslice, - nebo _).');
      return;
    }
    setBusy(true);
    try {
      await onSaveProfile(
        {
          handle: cleanHandle,
          displayName: formName.trim() || `@${cleanHandle}`,
          bio: formBio.trim(),
          avatarUrl: formAvatarUrl.trim() || undefined,
          githubLogin: formGithubLogin.trim() || undefined,
        },
        pushToGitHub
      );
      setStatusMsg(
        pushToGitHub
          ? 'Profil uložen lokálně i publikován do decks/_users/'
          : 'Profil uložen lokálně.'
      );
      setEditing(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Uložení profilu selhalo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="profile-view" aria-label={`Profil ${displayName}`}>
      <button type="button" className="text-action profile-back-btn" onClick={onBack}>
        ← Zpět
      </button>

      <header className="profile-hero">
        <div className="profile-hero-top">
          <Avatar
            kind="user"
            name={displayName}
            handle={effectiveHandle || 'ja'}
            avatarUrl={avatarUrl}
            theme={theme}
            size="lg"
            isSelf={isSelf}
          />
          <div className="profile-hero-info">
            <h1 className="profile-name">
              {displayName}
              {isSelf && <span className="subject-tag">Můj profil</span>}
            </h1>
            <div className="author-handle">
              {effectiveHandle ? `@${effectiveHandle}` : 'handle zatím nenastaven'}
              {githubLogin ? ` · GitHub: ${githubLogin}` : ''}
            </div>
            {bio && <p className="profile-bio">{bio}</p>}
          </div>
        </div>

        <div className="profile-hero-actions">
          {isSelf ? (
            <>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={onOpenCompose}
              >
                + Nový příspěvek
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setEditing((v) => !v)}
              >
                {editing ? 'Zavřít úpravy' : 'Upravit profil'}
              </button>
            </>
          ) : (
            <button
              type="button"
              className={`btn btn-sm${isFollowing ? ' btn-active' : ' btn-primary'}`}
              onClick={() => onToggleUserFollow(handle, !isFollowing)}
            >
              {isFollowing ? 'Sleduji ✓' : 'Sledovat'}
            </button>
          )}
        </div>

        <div className="subject-stats-grid profile-stats">
          <span>
            Příspěvky: <strong>{userPosts.length}</strong>
          </span>
          <span>
            Komentáře: <strong>{userCommentCount}</strong>
          </span>
          {isSelf && (
            <span>
              Sledované předměty: <strong>{followedDecks.length}</strong>
            </span>
          )}
        </div>

        {statusMsg && <div className="settings-sync-status status-success">{statusMsg}</div>}
        {errorMsg && <div className="inline-error-box">{errorMsg}</div>}

        {isSelf && editing && (
          <form
            className="profile-edit-form"
            onSubmit={(e) => void handleSaveSubmit(e, Boolean(pat.trim()))}
          >
            <div className="profile-edit-top-actions">
              {!pat.trim() && (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={onOpenAccessRequest}
                >
                  Požádat o PAT e-mailem
                </button>
              )}
              {pat.trim() && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={() => void handleLoadFromGitHub()}
                >
                  Načíst z vlastního GitHubu (PAT)
                </button>
              )}
            </div>

            <div className="form-grid">
              <label className="field">
                <span className="field-label">Jméno / přezdívka</span>
                <input
                  type="text"
                  className="text-input"
                  value={formName}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    setFormName(nextName);
                    if (!handleManuallyEdited) {
                      setFormHandle(sanitizeHandle(nextName));
                    }
                  }}
                  placeholder="Např. Jan Novák"
                />
              </label>

              <label className="field">
                <span className="field-label">@handle (generuje se automaticky)</span>
                <input
                  type="text"
                  className="text-input"
                  value={formHandle}
                  onChange={(e) => {
                    setHandleManuallyEdited(true);
                    setFormHandle(e.target.value);
                  }}
                  placeholder="jan-novak"
                />
              </label>
            </div>

            <label className="field">
              <span className="field-label">Krátké bio</span>
              <textarea
                className="note-textarea"
                rows={2}
                value={formBio}
                onChange={(e) => setFormBio(e.target.value)}
                placeholder="Ročník, obor, na co dělám poznámky…"
              />
            </label>

            <div className="profile-edit-buttons">
              <button
                type="button"
                className="btn btn-sm"
                disabled={busy}
                onClick={(e) => void handleSaveSubmit(e as unknown as FormEvent, false)}
              >
                Uložit jen lokálně
              </button>
              <button
                type="submit"
                className="btn btn-sm btn-primary"
                disabled={busy || !pat.trim()}
              >
                {busy ? 'Ukládám…' : 'Uložit i na GitHub'}
              </button>
            </div>
          </form>
        )}
      </header>

      <div className="segmented-tabs profile-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'posts'}
          className={`segmented-tab${tab === 'posts' ? ' is-active' : ''}`}
          onClick={() => setTab('posts')}
        >
          Příspěvky ({userPosts.length})
        </button>
        {isSelf && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'following'}
            className={`segmented-tab${tab === 'following' ? ' is-active' : ''}`}
            onClick={() => setTab('following')}
          >
            Sledované účty ({followedDecks.length + followedClassmates.length})
          </button>
        )}
      </div>

      {tab === 'posts' ? (
        userPosts.length === 0 ? (
          <div className="empty-state">
            <p>
              {isSelf
                ? 'Zatím jste nepublikovali žádný vlastní příspěvek.'
                : 'Tento uživatel zatím nepublikoval žádné příspěvky.'}
            </p>
            {isSelf && (
              <button type="button" className="btn" onClick={onOpenCompose}>
                Napsat první příspěvek
              </button>
            )}
          </div>
        ) : (
          <div className="feed-list">
            {userPosts.map((post) => (
              <UserPostCard
                key={post.id}
                post={post}
                deckTitle={post.deckId ? deckById.get(post.deckId)?.title : undefined}
                progress={progressMap[makePostKey(post.id)]}
                comments={commentsMap[makePostKey(post.id)] ?? []}
                profilesByHandle={profilesByHandle}
                currentUserHandle={localProfile.handle}
                canWrite={canWrite}
                theme={theme}
                onToggleRead={onTogglePostRead}
                onAnswerQuiz={onAnswerPostQuiz}
                onRetryQuiz={onRetryPostQuiz}
                onAddComment={onAddCommentForPost}
                onDeleteComment={onDeleteComment}
                onDeletePost={onDeletePost}
                onOpenUserProfile={onOpenUserProfile}
                onOpenSubjectProfile={onOpenSubjectProfile}
                onOpenAccessRequest={onOpenAccessRequest}
                onOpenLightbox={onOpenLightbox}
              />
            ))}
          </div>
        )
      ) : (
        <ul className="directory-list">
          {followedDecks.map((deck) => (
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
                    <span className="post-author-name">{deck.title}</span>
                    <span className="post-author-sub">
                      <span className="author-handle">@{deck.slug}</span>
                      <span className="meta-dot">·</span>
                      <span>Předmět</span>
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-active"
                  onClick={() => onToggleDeck(deck.id, false)}
                >
                  Přestat sledovat
                </button>
              </div>
            </li>
          ))}
          {followedClassmates.map((u) => (
            <li key={u.handle} className="account-card">
              <div className="account-card-top">
                <button
                  type="button"
                  className="post-author-btn"
                  onClick={() => onOpenUserProfile(u.handle)}
                >
                  <Avatar
                    kind="user"
                    name={u.displayName}
                    handle={u.handle}
                    avatarUrl={u.avatarUrl}
                    theme={theme}
                    size="md"
                  />
                  <span className="post-author-meta">
                    <span className="post-author-name">{u.displayName}</span>
                    <span className="post-author-sub">
                      <span className="author-handle">@{u.handle}</span>
                      <span className="meta-dot">·</span>
                      <span>Spolužák</span>
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-active"
                  onClick={() => onToggleUserFollow(u.handle, false)}
                >
                  Přestat sledovat
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
