import { useEffect, useRef, useState } from 'react';
import type { FilterMode, OrderMode, SyncProgress, ThemeMode } from '../types';

interface TopBarProps {
  orderMode: OrderMode;
  filterMode: FilterMode;
  theme: ThemeMode;
  enabledSubjectCount: number;
  totalSubjectCount: number;
  syncProgress: SyncProgress;
  onOpenSubjects: () => void;
  onToggleOrder: () => void;
  onToggleFilter: () => void;
  onSync: () => void;
  onOpenSettings: () => void;
  onToggleTheme: () => void;
  onDismissSyncMessage: () => void;
}

export function TopBar({
  orderMode,
  filterMode,
  theme,
  enabledSubjectCount,
  totalSubjectCount,
  syncProgress,
  onOpenSubjects,
  onToggleOrder,
  onToggleFilter,
  onSync,
  onOpenSettings,
  onToggleTheme,
  onDismissSyncMessage,
}: TopBarProps) {
  const isSyncing = syncProgress.status === 'syncing';
  const progressPct =
    syncProgress.total > 0
      ? Math.min(100, Math.round((syncProgress.current / syncProgress.total) * 100))
      : 0;

  const [hidden, setHidden] = useState(false);
  const lastScrollY = useRef(0);

  useEffect(() => {
    lastScrollY.current = window.scrollY;

    const handleScroll = () => {
      const currentY = Math.max(0, window.scrollY);
      const delta = currentY - lastScrollY.current;

      if (currentY <= 60) {
        setHidden(false);
        lastScrollY.current = currentY;
        return;
      }

      if (Math.abs(delta) < 8) return;

      if (delta > 0) {
        setHidden(true);
      } else {
        setHidden(false);
      }
      lastScrollY.current = currentY;
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <header className={`topbar-wrap${hidden && !isSyncing ? ' topbar-hidden' : ''}`}>
      <div className="topbar">
        <button
          type="button"
          className="brand-button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        >
          Zkázotoč
        </button>

        <nav className="topbar-nav" aria-label="Hlavní ovládání">
          <button
            type="button"
            className="nav-btn"
            onClick={onOpenSubjects}
            title="Správa předmětů a statistiky"
          >
            Předměty ({enabledSubjectCount}/{totalSubjectCount})
          </button>

          <button
            type="button"
            className="nav-btn"
            onClick={onToggleOrder}
            title="Přepnout řazení mezi Podle předmětu a Prokládaně"
          >
            {orderMode === 'by-subject' ? 'Podle předmětu' : 'Prokládaně'}
          </button>

          <button
            type="button"
            className={`nav-btn${filterMode === 'unread' ? ' nav-btn-active' : ''}`}
            onClick={onToggleFilter}
            title="Přepnout mezi Vše a Nepřečtené"
          >
            {filterMode === 'all' ? 'Vše' : 'Nepřečtené'}
          </button>

          <button
            type="button"
            className="nav-btn"
            onClick={onSync}
            disabled={isSyncing}
            title="Synchronizovat balíčky z GitHubu"
          >
            {isSyncing ? 'Synchronizuji…' : 'Synchronizovat'}
          </button>

          <button
            type="button"
            className="nav-btn"
            onClick={onOpenSettings}
            title="Nastavení GitHubu a čtení"
          >
            Nastavení
          </button>

          <button
            type="button"
            className="nav-btn"
            onClick={onToggleTheme}
            title={`Přepnout na ${theme === 'light' ? 'tmavý' : 'světlý'} režim`}
            aria-label={`Přepnout na ${theme === 'light' ? 'tmavý' : 'světlý'} režim`}
          >
            {theme === 'light' ? 'Tmavý' : 'Světlý'}
          </button>
        </nav>
      </div>

      {syncProgress.status !== 'idle' && (
        <div
          className={`sync-banner sync-banner-${syncProgress.status}`}
          role="status"
          aria-live="polite"
        >
          <div className="sync-banner-row">
            <span className="sync-banner-text">{syncProgress.message}</span>
            {syncProgress.status !== 'syncing' && (
              <button
                type="button"
                className="text-action"
                onClick={onDismissSyncMessage}
              >
                Zavřít
              </button>
            )}
          </div>
          {syncProgress.status === 'syncing' && (
            <div className="progress-track">
              <div
                className={`progress-fill${syncProgress.total === 0 ? ' is-indeterminate' : ''}`}
                style={{ width: syncProgress.total > 0 ? `${progressPct}%` : '35%' }}
              />
            </div>
          )}
        </div>
      )}
    </header>
  );
}
