import { useEffect, useRef, useState } from 'react';
import type { ActiveView, LocalProfileSettings, SyncProgress, ThemeMode } from '../types';
import { Avatar } from './Avatar';

interface TopBarProps {
  activeView: ActiveView;
  theme: ThemeMode;
  profile: LocalProfileSettings;
  syncProgress: SyncProgress;
  onNavigate: (view: ActiveView) => void;
  onOpenCompose: () => void;
  onSync: () => void;
  onOpenSettings: () => void;
  onToggleTheme: () => void;
  onDismissSyncMessage: () => void;
}

export function TopBar({
  activeView,
  theme,
  profile,
  syncProgress,
  onNavigate,
  onOpenCompose,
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
      setHidden(delta > 0);
      lastScrollY.current = currentY;
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const isFeed = activeView.kind === 'feed';
  const isProfiles =
    activeView.kind === 'profiles' || activeView.kind === 'subject-profile';
  const isMyProfile =
    activeView.kind === 'user-profile' &&
    activeView.handle === (profile.handle || '__self__');
  const myProfileTarget: ActiveView = {
    kind: 'user-profile',
    handle: profile.handle || '__self__',
  };

  return (
    <>
      <header className={`topbar-wrap${hidden && !isSyncing ? ' topbar-hidden' : ''}`}>
        <div className="topbar">
          <button
            type="button"
            className="brand-button"
            onClick={() => {
              onNavigate({ kind: 'feed' });
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          >
            Zkázotoč
          </button>

          <nav className="topbar-nav" aria-label="Hlavní navigace">
            <button
              type="button"
              className={`nav-btn nav-desktop-item${isFeed ? ' nav-btn-active' : ''}`}
              onClick={() => onNavigate({ kind: 'feed' })}
            >
              Feed
            </button>

            <button
              type="button"
              className={`nav-btn nav-desktop-item${isProfiles ? ' nav-btn-active' : ''}`}
              onClick={() => onNavigate({ kind: 'profiles', tab: 'subjects' })}
            >
              Profily
            </button>

            <button
              type="button"
              className="nav-btn nav-btn-compose nav-desktop-item"
              onClick={onOpenCompose}
              title="Publikovat nový příspěvek nebo kvíz"
            >
              + Příspěvek
            </button>

            <button
              type="button"
              className={`nav-btn nav-profile-btn nav-desktop-item${isMyProfile ? ' nav-btn-active' : ''}`}
              onClick={() => onNavigate(myProfileTarget)}
              title="Můj profil"
            >
              <Avatar
                kind="user"
                name={profile.displayName || 'Já'}
                handle={profile.handle || 'ja'}
                avatarUrl={profile.avatarUrl}
                theme={theme}
                size="sm"
                isSelf
              />
              <span>{profile.handle ? `@${profile.handle}` : 'Můj profil'}</span>
            </button>

            <button
              type="button"
              className="nav-btn"
              onClick={onSync}
              disabled={isSyncing}
              title="Synchronizovat obsah z GitHubu"
            >
              {isSyncing ? 'Sync…' : 'Synchronizovat'}
            </button>

            <button
              type="button"
              className="nav-btn"
              onClick={onOpenSettings}
              title="Nastavení GitHubu, PAT a čtení"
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

      <nav className="mobile-bottom-nav" aria-label="Mobilní navigace">
        <button
          type="button"
          className={`mobile-nav-btn${isFeed ? ' is-active' : ''}`}
          onClick={() => onNavigate({ kind: 'feed' })}
        >
          Feed
        </button>
        <button
          type="button"
          className={`mobile-nav-btn${isProfiles ? ' is-active' : ''}`}
          onClick={() => onNavigate({ kind: 'profiles', tab: 'subjects' })}
        >
          Profily
        </button>
        <button
          type="button"
          className="mobile-nav-btn mobile-nav-compose"
          onClick={onOpenCompose}
        >
          + Příspěvek
        </button>
        <button
          type="button"
          className={`mobile-nav-btn${isMyProfile ? ' is-active' : ''}`}
          onClick={() => onNavigate(myProfileTarget)}
        >
          Profil
        </button>
      </nav>
    </>
  );
}
