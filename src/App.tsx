import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  ActiveView,
  AppSettings,
  FeedEntry,
  FeedScope,
  ItemProgress,
  LocalProfileSettings,
  PublicComment,
  StoredDeck,
  SyncProgress,
  UserPost,
  UserProfile,
} from './types';
import {
  deleteLocalComment,
  deleteLocalPost,
  getAllComments,
  getAllDecks,
  getAllPosts,
  getAllProfiles,
  getAllProgress,
  makeItemKey,
  makePostKey,
  resetDeckProgress,
  saveComment,
  saveItemProgress,
  savePost,
  saveProfile,
  setDeckEnabled,
} from './storage/db';
import { loadSettings, saveSettings } from './storage/settings';
import { ensureSampleDeckLoaded } from './sync/sampleLoader';
import {
  deleteCommentFromGitHub,
  deleteUserPostFromGitHub,
  publishCommentToGitHub,
  publishUserPostToGitHub,
  saveUserProfileToGitHub,
  syncFromGitHub,
  type PublishPostInput,
} from './sync/githubSync';
import { buildCombinedFeedEntries } from './utils/feed';
import { formatCzechPlural } from './utils/format';
import { TopBar } from './components/TopBar';
import { SegmentCard } from './components/SegmentCard';
import { QuizCard } from './components/QuizCard';
import { UserPostCard } from './components/UserPostCard';
import { ProfilesDirectory } from './components/ProfilesDirectory';
import { SubjectProfileView, UserProfileView } from './components/ProfileView';
import { ComposePostModal } from './components/ComposePostModal';
import { SettingsModal } from './components/SettingsModal';
import { AccessRequestModal } from './components/AccessRequestModal';
import { ImageLightbox } from './components/ImageLightbox';

interface LightboxState {
  url: string;
  alt: string;
  caption?: string;
}

const IDLE_SYNC: SyncProgress = {
  status: 'idle',
  message: '',
  current: 0,
  total: 0,
};

export function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [decks, setDecks] = useState<StoredDeck[]>([]);
  const [progressMap, setProgressMap] = useState<Record<string, ItemProgress>>({});
  const [commentsMap, setCommentsMap] = useState<Record<string, PublicComment[]>>({});
  const [posts, setPosts] = useState<UserPost[]>([]);
  const [profiles, setProfiles] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeView, setActiveView] = useState<ActiveView>({ kind: 'feed' });
  const [viewHistory, setViewHistory] = useState<ActiveView[]>([]);
  const [sessionReadKeys, setSessionReadKeys] = useState<Set<string>>(() => new Set());

  const [composeOpen, setComposeOpen] = useState(false);
  const [composeDefaultDeckId, setComposeDefaultDeckId] = useState<string>('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [accessModalTab, setAccessModalTab] = useState<'request' | 'activate' | null>(null);
  const [accessBannerDismissed, setAccessBannerDismissed] = useState(false);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [syncProgress, setSyncProgress] = useState<SyncProgress>(IDLE_SYNC);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const [loadedDecks, loadedProgress, loadedComments, loadedPosts, loadedProfiles] =
          await Promise.all([
            ensureSampleDeckLoaded(),
            getAllProgress(),
            getAllComments(),
            getAllPosts(),
            getAllProfiles(),
          ]);
        if (!active) return;
        setDecks(loadedDecks);
        setProgressMap(loadedProgress);
        setCommentsMap(loadedComments);
        setPosts(loadedPosts);
        setProfiles(loadedProfiles);
      } finally {
        if (active) setLoading(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, []);

  const navigate = useCallback(
    (next: ActiveView) => {
      setViewHistory((prev) => [...prev.slice(-10), activeView]);
      setActiveView(next);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [activeView]
  );

  const goBack = useCallback(() => {
    if (viewHistory.length === 0) {
      setActiveView({ kind: 'feed' });
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }
    const next = viewHistory[viewHistory.length - 1];
    setViewHistory((prev) => prev.slice(0, -1));
    setActiveView(next);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [viewHistory]);

  const updateSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  }, []);

  const handleToggleTheme = useCallback(() => {
    setSettings((prev) => {
      const next: AppSettings = {
        ...prev,
        theme: prev.theme === 'light' ? 'dark' : 'light',
      };
      saveSettings(next);
      return next;
    });
  }, []);

  const handleToggleOrder = useCallback(() => {
    setSettings((prev) => {
      const next: AppSettings = {
        ...prev,
        orderMode: prev.orderMode === 'by-subject' ? 'interleaved' : 'by-subject',
      };
      saveSettings(next);
      return next;
    });
  }, []);

  const handleToggleFilter = useCallback(() => {
    setSessionReadKeys(new Set());
    setSettings((prev) => {
      const next: AppSettings = {
        ...prev,
        filterMode: prev.filterMode === 'all' ? 'unread' : 'all',
      };
      saveSettings(next);
      return next;
    });
  }, []);

  const handleSetFeedScope = useCallback((feedScope: FeedScope) => {
    setSessionReadKeys(new Set());
    setSettings((prev) => {
      const next: AppSettings = { ...prev, feedScope };
      saveSettings(next);
      return next;
    });
  }, []);

  const handleSync = useCallback(
    async (overrideSettings?: AppSettings) => {
      const activeSettings = overrideSettings ?? settings;
      if (!activeSettings.owner.trim() || !activeSettings.repo.trim()) {
        setSettingsOpen(true);
        return;
      }

      try {
        const result = await syncFromGitHub(activeSettings, setSyncProgress);
        const [refreshedDecks, refreshedComments, refreshedPosts, refreshedProfiles] =
          await Promise.all([
            getAllDecks(),
            getAllComments(),
            getAllPosts(),
            getAllProfiles(),
          ]);
        setDecks(refreshedDecks);
        setCommentsMap(refreshedComments);
        setPosts(refreshedPosts);
        setProfiles(refreshedProfiles);
        setSessionReadKeys(new Set());

        const nextSettings: AppSettings = {
          ...activeSettings,
          lastSyncedAt: result.syncedAt,
        };
        setSettings(nextSettings);
        saveSettings(nextSettings);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Synchronizace z GitHubu se nezdařila.';
        setSyncProgress({
          status: 'error',
          message,
          current: 0,
          total: 0,
        });
      }
    },
    [settings]
  );

  const handleToggleRead = useCallback((deckId: string, itemId: string, read: boolean) => {
    const key = makeItemKey(deckId, itemId);
    setProgressMap((prev) => {
      const existing = prev[key];
      const updated: ItemProgress = {
        key,
        deckId,
        itemId,
        read,
        selectedOption: existing?.selectedOption,
        firstAttemptCorrect: existing?.firstAttemptCorrect,
        attempts: existing?.attempts ?? 0,
        correctAttempts: existing?.correctAttempts ?? 0,
        updatedAt: Date.now(),
      };
      void saveItemProgress(updated);
      return { ...prev, [key]: updated };
    });

    if (read) {
      setSessionReadKeys((prev) => {
        const next = new Set(prev);
        next.add(key);
        return next;
      });
    }
  }, []);

  const handleAnswerQuiz = useCallback(
    (deckId: string, itemId: string, optionIndex: number, isCorrect: boolean) => {
      const key = makeItemKey(deckId, itemId);
      setProgressMap((prev) => {
        const existing = prev[key];
        const prevAttempts = existing?.attempts ?? 0;
        const updated: ItemProgress = {
          key,
          deckId,
          itemId,
          read: true,
          selectedOption: optionIndex,
          firstAttemptCorrect:
            prevAttempts === 0 ? isCorrect : existing?.firstAttemptCorrect ?? isCorrect,
          attempts: prevAttempts + 1,
          correctAttempts: (existing?.correctAttempts ?? 0) + (isCorrect ? 1 : 0),
          updatedAt: Date.now(),
        };
        void saveItemProgress(updated);
        return { ...prev, [key]: updated };
      });

      setSessionReadKeys((prev) => {
        const next = new Set(prev);
        next.add(key);
        return next;
      });
    },
    []
  );

  const handleRetryQuiz = useCallback((deckId: string, itemId: string) => {
    const key = makeItemKey(deckId, itemId);
    setProgressMap((prev) => {
      const existing = prev[key];
      if (!existing) return prev;
      const updated: ItemProgress = {
        ...existing,
        selectedOption: undefined,
        updatedAt: Date.now(),
      };
      void saveItemProgress(updated);
      return { ...prev, [key]: updated };
    });
  }, []);

  const handleTogglePostRead = useCallback((post: UserPost, read: boolean) => {
    const key = makePostKey(post.id);
    const scope = post.deckId || `_user:${post.authorHandle}`;
    setProgressMap((prev) => {
      const existing = prev[key];
      const updated: ItemProgress = {
        key,
        deckId: scope,
        itemId: post.id,
        read,
        selectedOption: existing?.selectedOption,
        firstAttemptCorrect: existing?.firstAttemptCorrect,
        attempts: existing?.attempts ?? 0,
        correctAttempts: existing?.correctAttempts ?? 0,
        updatedAt: Date.now(),
      };
      void saveItemProgress(updated);
      return { ...prev, [key]: updated };
    });
    if (read) {
      setSessionReadKeys((prev) => {
        const next = new Set(prev);
        next.add(key);
        return next;
      });
    }
  }, []);

  const handleAnswerPostQuiz = useCallback(
    (post: UserPost, optionIndex: number, isCorrect: boolean) => {
      const key = makePostKey(post.id);
      const scope = post.deckId || `_user:${post.authorHandle}`;
      setProgressMap((prev) => {
        const existing = prev[key];
        const prevAttempts = existing?.attempts ?? 0;
        const updated: ItemProgress = {
          key,
          deckId: scope,
          itemId: post.id,
          read: true,
          selectedOption: optionIndex,
          firstAttemptCorrect:
            prevAttempts === 0 ? isCorrect : existing?.firstAttemptCorrect ?? isCorrect,
          attempts: prevAttempts + 1,
          correctAttempts: (existing?.correctAttempts ?? 0) + (isCorrect ? 1 : 0),
          updatedAt: Date.now(),
        };
        void saveItemProgress(updated);
        return { ...prev, [key]: updated };
      });
      setSessionReadKeys((prev) => {
        const next = new Set(prev);
        next.add(key);
        return next;
      });
    },
    []
  );

  const handleRetryPostQuiz = useCallback((post: UserPost) => {
    const key = makePostKey(post.id);
    setProgressMap((prev) => {
      const existing = prev[key];
      if (!existing) return prev;
      const updated: ItemProgress = {
        ...existing,
        selectedOption: undefined,
        updatedAt: Date.now(),
      };
      void saveItemProgress(updated);
      return { ...prev, [key]: updated };
    });
  }, []);

  const handleToggleDeck = useCallback(async (deckId: string, enabled: boolean) => {
    await setDeckEnabled(deckId, enabled);
    setDecks((prev) => prev.map((d) => (d.id === deckId ? { ...d, enabled } : d)));
  }, []);

  const handleToggleUserFollow = useCallback((handle: string, follow: boolean) => {
    setSettings((prev) => {
      const set = new Set(prev.unfollowedUsers);
      if (follow) {
        set.delete(handle);
      } else {
        set.add(handle);
      }
      const next: AppSettings = { ...prev, unfollowedUsers: Array.from(set) };
      saveSettings(next);
      return next;
    });
  }, []);

  const handleResetDeck = useCallback(async (deckId: string) => {
    await resetDeckProgress(deckId);
    setProgressMap((prev) => {
      const next: Record<string, ItemProgress> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (v.deckId !== deckId) next[k] = v;
      }
      return next;
    });
    setSessionReadKeys((prev) => {
      const next = new Set<string>();
      for (const k of prev) {
        if (!k.startsWith(`${deckId}::`)) next.add(k);
      }
      return next;
    });
  }, []);

  const handleAddCommentForEntry = useCallback(
    async (entry: FeedEntry, text: string) => {
      const created = await publishCommentToGitHub(settings, {
        itemKey: entry.key,
        deckId: entry.deckId,
        deckSlug: entry.deckSlug,
        itemId: entry.item.id,
        authorHandle: settings.profile.handle,
        authorName: settings.profile.displayName || `@${settings.profile.handle}`,
        text,
      });
      await saveComment(created);
      setCommentsMap((prev) => {
        const existing = prev[created.itemKey] ?? [];
        return { ...prev, [created.itemKey]: [...existing, created] };
      });
    },
    [settings]
  );

  const handleAddCommentForPost = useCallback(
    async (post: UserPost, text: string) => {
      const created = await publishCommentToGitHub(settings, {
        itemKey: makePostKey(post.id),
        deckId: post.deckId || `_user:${post.authorHandle}`,
        deckSlug: post.deckSlug || `_users/${post.authorHandle}`,
        itemId: post.id,
        authorHandle: settings.profile.handle,
        authorName: settings.profile.displayName || `@${settings.profile.handle}`,
        text,
      });
      await saveComment(created);
      setCommentsMap((prev) => {
        const existing = prev[created.itemKey] ?? [];
        return { ...prev, [created.itemKey]: [...existing, created] };
      });
    },
    [settings]
  );

  const handleDeleteComment = useCallback(
    async (comment: PublicComment) => {
      await deleteCommentFromGitHub(settings, comment);
      await deleteLocalComment(comment.id);
      setCommentsMap((prev) => {
        const next: Record<string, PublicComment[]> = {};
        for (const [k, list] of Object.entries(prev)) {
          const filtered = list.filter((c) => c.id !== comment.id);
          if (filtered.length > 0) next[k] = filtered;
        }
        return next;
      });
    },
    [settings]
  );

  const handlePublishPost = useCallback(
    async (input: PublishPostInput, imageFile?: File | null) => {
      const created = await publishUserPostToGitHub(settings, input, imageFile);
      await savePost(created);
      setPosts((prev) => [created, ...prev]);
      setSyncProgress({
        status: 'success',
        message: 'Příspěvek byl publikován do repozitáře.',
        current: 1,
        total: 1,
      });
    },
    [settings]
  );

  const handleDeletePost = useCallback(
    async (post: UserPost) => {
      await deleteUserPostFromGitHub(settings, post);
      await deleteLocalPost(post.id);
      setPosts((prev) => prev.filter((p) => p.id !== post.id));
    },
    [settings]
  );

  const handleSaveProfile = useCallback(
    async (nextProfile: LocalProfileSettings, pushToGitHub: boolean) => {
      const nextSettings: AppSettings = {
        ...settings,
        profile: nextProfile,
      };
      setSettings(nextSettings);
      saveSettings(nextSettings);

      if (pushToGitHub) {
        const saved = await saveUserProfileToGitHub(nextSettings, nextProfile);
        await saveProfile(saved);
        setProfiles((prev) => {
          const rest = prev.filter((p) => p.handle !== saved.handle);
          return [...rest, saved].sort((a, b) => a.displayName.localeCompare(b.displayName, 'cs'));
        });
      }

      if (activeView.kind === 'user-profile') {
        setActiveView({ kind: 'user-profile', handle: nextProfile.handle });
      }
    },
    [settings, activeView.kind]
  );

  const handleSaveLocalIdentity = useCallback((nextProfile: LocalProfileSettings) => {
    setSettings((prev) => {
      const next: AppSettings = { ...prev, profile: nextProfile };
      saveSettings(next);
      return next;
    });
  }, []);

  const handleActivateAccess = useCallback(
    async (pat: string, nextProfile: LocalProfileSettings, publishProfile: boolean) => {
      const nextSettings: AppSettings = {
        ...settings,
        pat,
        profile: nextProfile,
      };
      setSettings(nextSettings);
      saveSettings(nextSettings);

      if (publishProfile) {
        const saved = await saveUserProfileToGitHub(nextSettings, nextProfile);
        await saveProfile(saved);
        setProfiles((prev) => {
          const rest = prev.filter((p) => p.handle !== saved.handle);
          return [...rest, saved].sort((a, b) => a.displayName.localeCompare(b.displayName, 'cs'));
        });
      }

      setSyncProgress({
        status: 'success',
        message: `Přístup aktivován pro @${nextProfile.handle}.`,
        current: 1,
        total: 1,
      });
    },
    [settings]
  );

  const profilesByHandle = useMemo(() => {
    const map = new Map<string, UserProfile>();
    for (const p of profiles) map.set(p.handle, p);
    if (settings.profile.handle) {
      map.set(settings.profile.handle, {
        handle: settings.profile.handle,
        displayName: settings.profile.displayName || `@${settings.profile.handle}`,
        bio: settings.profile.bio,
        avatarUrl: settings.profile.avatarUrl,
        githubLogin: settings.profile.githubLogin,
        updatedAt: Date.now(),
      });
    }
    return map;
  }, [profiles, settings.profile]);

  const unfollowedUsersSet = useMemo(
    () => new Set(settings.unfollowedUsers),
    [settings.unfollowedUsers]
  );

  const canWrite = Boolean(settings.pat.trim()) && Boolean(settings.profile.handle.trim());

  const feedEntries = useMemo(
    () =>
      buildCombinedFeedEntries({
        decks,
        posts,
        unfollowedUsers: unfollowedUsersSet,
        orderMode: settings.orderMode,
        filterMode: settings.filterMode,
        feedScope: settings.feedScope,
        progressMap,
        sessionReadKeys,
      }),
    [
      decks,
      posts,
      unfollowedUsersSet,
      settings.orderMode,
      settings.filterMode,
      settings.feedScope,
      progressMap,
      sessionReadKeys,
    ]
  );

  const firstUnreadEntry = useMemo(
    () => feedEntries.find((e) => !progressMap[e.key]?.read),
    [feedEntries, progressMap]
  );

  const enabledSubjectCount = useMemo(
    () => decks.filter((d) => d.enabled).length,
    [decks]
  );

  const handleJumpToFirstUnread = () => {
    if (!firstUnreadEntry) return;
    const el = document.getElementById(`feed-item-${firstUnreadEntry.key}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const openCompose = (deckId = '') => {
    setComposeDefaultDeckId(deckId);
    setComposeOpen(true);
  };

  const openAccessRequest = (tab: 'request' | 'activate' = 'request') => setAccessModalTab(tab);

  const activeSubjectDeck =
    activeView.kind === 'subject-profile'
      ? decks.find((d) => d.id === activeView.deckId)
      : undefined;

  return (
    <div className="app-shell">
      <TopBar
        activeView={activeView}
        theme={settings.theme}
        profile={settings.profile}
        syncProgress={syncProgress}
        onNavigate={navigate}
        onOpenCompose={() => openCompose()}
        onSync={() => void handleSync()}
        onOpenSettings={() => setSettingsOpen(true)}
        onToggleTheme={handleToggleTheme}
        onDismissSyncMessage={() => setSyncProgress(IDLE_SYNC)}
      />

      <main className="feed-container">
        {!loading && activeView.kind === 'feed' && (
          <>
            {decks.length === 1 && decks[0].isSample && (
              <div className="sample-notice">
                <span>
                  Prohlížíte vestavěnou ukázku. Klepněte na <strong>Synchronizovat</strong> pro
                  stažení obsahu z{' '}
                  <code>
                    {settings.owner}/{settings.repo}
                  </code>{' '}
                  (včetně příspěvků a komentářů spolužáků).
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void handleSync()}
                >
                  Synchronizovat
                </button>
              </div>
            )}

            {!canWrite && !accessBannerDismissed && (
              <div className="access-banner" role="region" aria-label="Aktivace přístupu pro spolužáky">
                <div className="access-banner-copy">
                  <strong>Chcete komentovat a přidávat vlastní příspěvky?</strong>
                  <span>
                    Zvolte si <code>@handle</code> a odešlete krátkou ověřovací zprávu pro získání
                    přístupového tokenu (PAT).
                  </span>
                </div>
                <div className="access-banner-actions">
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => openAccessRequest('request')}
                  >
                    Požádat o přístup (PAT)
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => openAccessRequest('activate')}
                  >
                    Už mám PAT
                  </button>
                  <button
                    type="button"
                    className="text-action"
                    onClick={() => setAccessBannerDismissed(true)}
                  >
                    Skrýt
                  </button>
                </div>
              </div>
            )}

            <div className="feed-controls-bar">
              <div className="feed-controls-group">
                <button
                  type="button"
                  className={`chip-btn${settings.feedScope === 'all' ? ' is-active' : ''}`}
                  onClick={() => handleSetFeedScope('all')}
                >
                  Vše
                </button>
                <button
                  type="button"
                  className={`chip-btn${settings.feedScope === 'posts' ? ' is-active' : ''}`}
                  onClick={() => handleSetFeedScope('posts')}
                >
                  Spolužáci ({posts.length})
                </button>
                <button
                  type="button"
                  className={`chip-btn${settings.feedScope === 'decks' ? ' is-active' : ''}`}
                  onClick={() => handleSetFeedScope('decks')}
                >
                  Předměty
                </button>
              </div>

              <div className="feed-controls-group">
                <button
                  type="button"
                  className="chip-btn"
                  onClick={handleToggleOrder}
                  title="Přepnout řazení předmětů"
                >
                  {settings.orderMode === 'by-subject' ? 'Podle předmětu' : 'Prokládaně'}
                </button>
                <button
                  type="button"
                  className={`chip-btn${settings.filterMode === 'unread' ? ' is-active' : ''}`}
                  onClick={handleToggleFilter}
                >
                  {settings.filterMode === 'all' ? 'Vše i přečtené' : 'Jen nepřečtené'}
                </button>
              </div>
            </div>

            {feedEntries.length > 0 && (
              <div className="feed-subbar">
                <span className="feed-count">
                  {formatCzechPlural(feedEntries.length, 'položka', 'položky', 'položek')}
                  {settings.filterMode === 'unread' ? ' (nepřečtené)' : ''}
                </span>
                {firstUnreadEntry && (
                  <button
                    type="button"
                    className="text-action"
                    onClick={handleJumpToFirstUnread}
                  >
                    Přejít na první nepřečtené
                  </button>
                )}
              </div>
            )}
          </>
        )}

        {loading ? (
          <div className="empty-state">Načítám studijní feed…</div>
        ) : activeView.kind === 'profiles' ? (
          <ProfilesDirectory
            initialTab={activeView.tab}
            decks={decks}
            profiles={profiles}
            currentProfile={settings.profile}
            posts={posts}
            progressMap={progressMap}
            commentsMap={commentsMap}
            unfollowedUsers={unfollowedUsersSet}
            theme={settings.theme}
            onToggleDeck={(id, enabled) => void handleToggleDeck(id, enabled)}
            onToggleUserFollow={handleToggleUserFollow}
            onOpenSubjectProfile={(deckId) =>
              navigate({ kind: 'subject-profile', deckId })
            }
            onOpenUserProfile={(handle) => navigate({ kind: 'user-profile', handle })}
          />
        ) : activeView.kind === 'subject-profile' && activeSubjectDeck ? (
          <SubjectProfileView
            deck={activeSubjectDeck}
            posts={posts}
            progressMap={progressMap}
            commentsMap={commentsMap}
            profilesByHandle={profilesByHandle}
            currentUserHandle={settings.profile.handle}
            canWrite={canWrite}
            theme={settings.theme}
            autoMarkOnScroll={settings.autoMarkOnScroll}
            onBack={goBack}
            onToggleDeck={(id, enabled) => void handleToggleDeck(id, enabled)}
            onResetDeck={(id) => void handleResetDeck(id)}
            onComposeForDeck={(deckId) => openCompose(deckId)}
            onToggleRead={handleToggleRead}
            onAnswerQuiz={handleAnswerQuiz}
            onRetryQuiz={handleRetryQuiz}
            onTogglePostRead={handleTogglePostRead}
            onAnswerPostQuiz={handleAnswerPostQuiz}
            onRetryPostQuiz={handleRetryPostQuiz}
            onAddCommentForEntry={handleAddCommentForEntry}
            onAddCommentForPost={handleAddCommentForPost}
            onDeleteComment={handleDeleteComment}
            onDeletePost={handleDeletePost}
            onOpenSubjectProfile={(deckId) =>
              navigate({ kind: 'subject-profile', deckId })
            }
            onOpenUserProfile={(handle) => navigate({ kind: 'user-profile', handle })}
            onOpenAccessRequest={openAccessRequest}
            onOpenLightbox={(url, alt, caption) => setLightbox({ url, alt, caption })}
          />
        ) : activeView.kind === 'user-profile' ? (
          <UserProfileView
            handle={activeView.handle}
            isSelf={
              activeView.handle === '__self__' ||
              (Boolean(settings.profile.handle) && activeView.handle === settings.profile.handle)
            }
            profile={profilesByHandle.get(activeView.handle)}
            localProfile={settings.profile}
            pat={settings.pat}
            decks={decks}
            profiles={profiles}
            profilesByHandle={profilesByHandle}
            posts={posts}
            progressMap={progressMap}
            commentsMap={commentsMap}
            unfollowedUsers={unfollowedUsersSet}
            theme={settings.theme}
            onBack={goBack}
            onToggleUserFollow={handleToggleUserFollow}
            onToggleDeck={(id, enabled) => void handleToggleDeck(id, enabled)}
            onSaveProfile={handleSaveProfile}
            onOpenCompose={() => openCompose()}
            onTogglePostRead={handleTogglePostRead}
            onAnswerPostQuiz={handleAnswerPostQuiz}
            onRetryPostQuiz={handleRetryPostQuiz}
            onAddCommentForPost={handleAddCommentForPost}
            onDeleteComment={handleDeleteComment}
            onDeletePost={handleDeletePost}
            onOpenSubjectProfile={(deckId) =>
              navigate({ kind: 'subject-profile', deckId })
            }
            onOpenUserProfile={(handle) => navigate({ kind: 'user-profile', handle })}
            onOpenAccessRequest={openAccessRequest}
            onOpenLightbox={(url, alt, caption) => setLightbox({ url, alt, caption })}
          />
        ) : enabledSubjectCount === 0 && settings.feedScope === 'decks' && decks.length > 0 ? (
          <div className="empty-state">
            <p>Momentálně nesledujete žádný předmět.</p>
            <button
              type="button"
              className="btn"
              onClick={() => navigate({ kind: 'profiles', tab: 'subjects' })}
            >
              Vybrat předměty ke sledování
            </button>
          </div>
        ) : feedEntries.length === 0 ? (
          <div className="empty-state">
            {settings.feedScope === 'posts' ? (
              <>
                <p>Zatím zde nejsou žádné příspěvky od spolužáků.</p>
                <button type="button" className="btn btn-primary" onClick={() => openCompose()}>
                  Publikovat první příspěvek
                </button>
              </>
            ) : settings.filterMode === 'unread' ? (
              <>
                <p>Ve sledovaných účtech nezbývají žádné nepřečtené položky.</p>
                <button type="button" className="btn" onClick={handleToggleFilter}>
                  Zobrazit vše
                </button>
              </>
            ) : (
              <>
                <p>Nebyly nalezeny žádné příspěvky ani studijní položky.</p>
                <button
                  type="button"
                  className="btn"
                  onClick={() => navigate({ kind: 'profiles', tab: 'subjects' })}
                >
                  Otevřít profily
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="feed-list">
            {feedEntries.map((entry) => {
              const prog = progressMap[entry.key];
              const comments = commentsMap[entry.key] ?? [];
              if (entry.kind === 'user-post') {
                return (
                  <UserPostCard
                    key={entry.key}
                    post={entry.post}
                    deckTitle={entry.deckTitle}
                    progress={prog}
                    comments={comments}
                    profilesByHandle={profilesByHandle}
                    currentUserHandle={settings.profile.handle}
                    canWrite={canWrite}
                    theme={settings.theme}
                    onToggleRead={handleTogglePostRead}
                    onAnswerQuiz={handleAnswerPostQuiz}
                    onRetryQuiz={handleRetryPostQuiz}
                    onAddComment={handleAddCommentForPost}
                    onDeleteComment={handleDeleteComment}
                    onDeletePost={handleDeletePost}
                    onOpenUserProfile={(handle) => navigate({ kind: 'user-profile', handle })}
                    onOpenSubjectProfile={(deckId) =>
                      navigate({ kind: 'subject-profile', deckId })
                    }
                    onOpenAccessRequest={openAccessRequest}
                    onOpenLightbox={(url, alt, caption) => setLightbox({ url, alt, caption })}
                  />
                );
              }
              if (entry.item.type === 'segment') {
                return (
                  <SegmentCard
                    key={entry.key}
                    entry={entry}
                    item={entry.item}
                    progress={prog}
                    comments={comments}
                    profilesByHandle={profilesByHandle}
                    currentUserHandle={settings.profile.handle}
                    canWrite={canWrite}
                    theme={settings.theme}
                    autoMarkOnScroll={settings.autoMarkOnScroll}
                    onToggleRead={handleToggleRead}
                    onAddComment={handleAddCommentForEntry}
                    onDeleteComment={handleDeleteComment}
                    onOpenSubjectProfile={(deckId) =>
                      navigate({ kind: 'subject-profile', deckId })
                    }
                    onOpenUserProfile={(handle) => navigate({ kind: 'user-profile', handle })}
                    onOpenAccessRequest={openAccessRequest}
                    onOpenLightbox={(url, alt, caption) => setLightbox({ url, alt, caption })}
                  />
                );
              }
              return (
                <QuizCard
                  key={entry.key}
                  entry={entry}
                  item={entry.item}
                  progress={prog}
                  comments={comments}
                  profilesByHandle={profilesByHandle}
                  currentUserHandle={settings.profile.handle}
                  canWrite={canWrite}
                  theme={settings.theme}
                  onAnswerQuiz={handleAnswerQuiz}
                  onRetryQuiz={handleRetryQuiz}
                  onAddComment={handleAddCommentForEntry}
                  onDeleteComment={handleDeleteComment}
                  onOpenSubjectProfile={(deckId) =>
                    navigate({ kind: 'subject-profile', deckId })
                  }
                  onOpenUserProfile={(handle) => navigate({ kind: 'user-profile', handle })}
                  onOpenAccessRequest={openAccessRequest}
                  onOpenLightbox={(url, alt, caption) => setLightbox({ url, alt, caption })}
                />
              );
            })}
          </div>
        )}
      </main>

      {composeOpen && (
        <ComposePostModal
          decks={decks}
          profile={settings.profile}
          hasPat={Boolean(settings.pat.trim())}
          defaultDeckId={composeDefaultDeckId}
          onPublish={handlePublishPost}
          onOpenAccessRequest={openAccessRequest}
          onClose={() => setComposeOpen(false)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          syncProgress={syncProgress}
          onSaveSettings={updateSettings}
          onSyncNow={(override) => handleSync(override)}
          onOpenAccessRequest={openAccessRequest}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {accessModalTab && (
        <AccessRequestModal
          settings={settings}
          initialTab={accessModalTab}
          onSaveLocalIdentity={handleSaveLocalIdentity}
          onActivateAccess={handleActivateAccess}
          onClose={() => setAccessModalTab(null)}
        />
      )}

      {lightbox && (
        <ImageLightbox
          url={lightbox.url}
          alt={lightbox.alt}
          caption={lightbox.caption}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
}

export default App;
