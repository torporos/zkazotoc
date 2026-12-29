import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AppSettings,
  ItemNote,
  ItemProgress,
  StoredDeck,
  SyncProgress,
} from './types';
import {
  addNote,
  deleteNote,
  getAllDecks,
  getAllNotes,
  getAllProgress,
  makeItemKey,
  resetDeckProgress,
  saveItemProgress,
  setDeckEnabled,
  updateNote,
} from './storage/db';
import { loadSettings, saveSettings } from './storage/settings';
import { ensureSampleDeckLoaded } from './sync/sampleLoader';
import { syncFromGitHub } from './sync/githubSync';
import { buildFeedEntries } from './utils/feed';
import { TopBar } from './components/TopBar';
import { SegmentCard } from './components/SegmentCard';
import { QuizCard } from './components/QuizCard';
import { SubjectsModal } from './components/SubjectsModal';
import { SettingsModal } from './components/SettingsModal';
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

function formatCzechItemCount(count: number): string {
  if (count === 1) return '1 položka';
  if (count >= 2 && count <= 4) return `${count} položky`;
  return `${count} položek`;
}

export function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [decks, setDecks] = useState<StoredDeck[]>([]);
  const [progressMap, setProgressMap] = useState<Record<string, ItemProgress>>({});
  const [notesMap, setNotesMap] = useState<Record<string, ItemNote[]>>({});
  const [loading, setLoading] = useState(true);

  // Keys marked read during the current Unread-Only session so scroll never jumps
  const [sessionReadKeys, setSessionReadKeys] = useState<Set<string>>(() => new Set());

  const [subjectsOpen, setSubjectsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [syncProgress, setSyncProgress] = useState<SyncProgress>(IDLE_SYNC);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const [loadedDecks, loadedProgress, loadedNotes] = await Promise.all([
          ensureSampleDeckLoaded(),
          getAllProgress(),
          getAllNotes(),
        ]);
        if (!active) return;
        setDecks(loadedDecks);
        setProgressMap(loadedProgress);
        setNotesMap(loadedNotes);
      } finally {
        if (active) setLoading(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, []);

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

  const handleSync = useCallback(
    async (overrideSettings?: AppSettings) => {
      const activeSettings = overrideSettings ?? settings;
      if (!activeSettings.owner.trim() || !activeSettings.repo.trim()) {
        setSettingsOpen(true);
        return;
      }

      try {
        const result = await syncFromGitHub(activeSettings, setSyncProgress);
        const refreshedDecks = await getAllDecks();
        setDecks(refreshedDecks);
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

  const handleToggleDeck = useCallback(async (deckId: string, enabled: boolean) => {
    await setDeckEnabled(deckId, enabled);
    setDecks((prev) => prev.map((d) => (d.id === deckId ? { ...d, enabled } : d)));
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

  const handleAddNote = useCallback(async (deckId: string, itemId: string, text: string) => {
    const created = await addNote(deckId, itemId, text);
    setNotesMap((prev) => {
      const existing = prev[created.itemKey] ?? [];
      return { ...prev, [created.itemKey]: [...existing, created] };
    });
  }, []);

  const handleUpdateNote = useCallback(async (noteId: string, text: string) => {
    const updated = await updateNote(noteId, text);
    if (!updated) return;
    setNotesMap((prev) => {
      const existing = prev[updated.itemKey] ?? [];
      return {
        ...prev,
        [updated.itemKey]: existing.map((n) => (n.id === noteId ? updated : n)),
      };
    });
  }, []);

  const handleDeleteNote = useCallback(async (noteId: string) => {
    await deleteNote(noteId);
    setNotesMap((prev) => {
      const next: Record<string, ItemNote[]> = {};
      for (const [k, list] of Object.entries(prev)) {
        const filtered = list.filter((n) => n.id !== noteId);
        if (filtered.length > 0) next[k] = filtered;
      }
      return next;
    });
  }, []);

  const feedEntries = useMemo(
    () =>
      buildFeedEntries(
        decks,
        settings.orderMode,
        settings.filterMode,
        progressMap,
        sessionReadKeys
      ),
    [decks, settings.orderMode, settings.filterMode, progressMap, sessionReadKeys]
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
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="app-shell">
      <TopBar
        orderMode={settings.orderMode}
        filterMode={settings.filterMode}
        theme={settings.theme}
        enabledSubjectCount={enabledSubjectCount}
        totalSubjectCount={decks.length}
        syncProgress={syncProgress}
        onOpenSubjects={() => setSubjectsOpen(true)}
        onToggleOrder={handleToggleOrder}
        onToggleFilter={handleToggleFilter}
        onSync={() => void handleSync()}
        onOpenSettings={() => setSettingsOpen(true)}
        onToggleTheme={handleToggleTheme}
        onDismissSyncMessage={() => setSyncProgress(IDLE_SYNC)}
      />

      <main className="feed-container">
        {!loading && decks.length === 1 && decks[0].isSample && (
          <div className="sample-notice">
            <span>
              Prohlížíte vestavěnou ukázku. Klepněte na Synchronizovat pro stažení obsahu z{' '}
              <code>
                {settings.owner}/{settings.repo}
              </code>{' '}
              nebo změňte repozitář v Nastavení.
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

        {!loading && feedEntries.length > 0 && (
          <div className="feed-subbar">
            <span className="feed-count">
              {formatCzechItemCount(feedEntries.length)}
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

        {loading ? (
          <div className="empty-state">Načítám studijní balíčky…</div>
        ) : enabledSubjectCount === 0 && decks.length > 0 ? (
          <div className="empty-state">
            <p>Všechny předměty jsou momentálně vypnuté.</p>
            <button
              type="button"
              className="btn"
              onClick={() => setSubjectsOpen(true)}
            >
              Otevřít předměty
            </button>
          </div>
        ) : feedEntries.length === 0 ? (
          <div className="empty-state">
            {settings.filterMode === 'unread' ? (
              <>
                <p>V zapnutých předmětech nezbývají žádné nepřečtené položky.</p>
                <button type="button" className="btn" onClick={handleToggleFilter}>
                  Zobrazit vše
                </button>
              </>
            ) : (
              <>
                <p>Nebyly nalezeny žádné studijní položky.</p>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setSettingsOpen(true)}
                >
                  Nastavit synchronizaci z GitHubu
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="feed-list">
            {feedEntries.map((entry) => {
              const prog = progressMap[entry.key];
              const notes = notesMap[entry.key] ?? [];
              if (entry.item.type === 'segment') {
                return (
                  <SegmentCard
                    key={entry.key}
                    entry={entry}
                    item={entry.item}
                    progress={prog}
                    notes={notes}
                    autoMarkOnScroll={settings.autoMarkOnScroll}
                    onToggleRead={handleToggleRead}
                    onAddNote={handleAddNote}
                    onUpdateNote={handleUpdateNote}
                    onDeleteNote={handleDeleteNote}
                    onOpenLightbox={(url, alt, caption) =>
                      setLightbox({ url, alt, caption })
                    }
                  />
                );
              }
              return (
                <QuizCard
                  key={entry.key}
                  entry={entry}
                  item={entry.item}
                  progress={prog}
                  notes={notes}
                  onAnswerQuiz={handleAnswerQuiz}
                  onRetryQuiz={handleRetryQuiz}
                  onAddNote={handleAddNote}
                  onUpdateNote={handleUpdateNote}
                  onDeleteNote={handleDeleteNote}
                  onOpenLightbox={(url, alt, caption) =>
                    setLightbox({ url, alt, caption })
                  }
                />
              );
            })}
          </div>
        )}
      </main>

      {subjectsOpen && (
        <SubjectsModal
          decks={decks}
          progressMap={progressMap}
          notesMap={notesMap}
          onToggleDeck={(id, enabled) => void handleToggleDeck(id, enabled)}
          onResetDeck={(id) => void handleResetDeck(id)}
          onClose={() => setSubjectsOpen(false)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          syncProgress={syncProgress}
          onSaveSettings={updateSettings}
          onSyncNow={(override) => handleSync(override)}
          onClose={() => setSettingsOpen(false)}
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
