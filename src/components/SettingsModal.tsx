import { useEffect, useState, type FormEvent } from 'react';
import type { AppSettings, SyncProgress } from '../types';
import { DEFAULT_GITHUB_REPO } from '../storage/settings';

interface SettingsModalProps {
  settings: AppSettings;
  syncProgress: SyncProgress;
  onSaveSettings: (next: AppSettings) => void;
  onSyncNow: (overrideSettings: AppSettings) => Promise<void>;
  onClose: () => void;
}

function formatLastSynced(ts: number | null): string {
  if (!ts) return 'Nikdy nesynchronizováno';
  try {
    return new Intl.DateTimeFormat('cs-CZ', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleString('cs-CZ');
  }
}

export function SettingsModal({
  settings,
  syncProgress,
  onSaveSettings,
  onSyncNow,
  onClose,
}: SettingsModalProps) {
  const [form, setForm] = useState<AppSettings>(settings);
  const [showPat, setShowPat] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const isSyncing = syncProgress.status === 'syncing';

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    onSaveSettings(form);
    onClose();
  };

  const handleSaveAndSync = async () => {
    onSaveSettings(form);
    await onSyncNow(form);
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Nastavení"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <h2 className="modal-title">Nastavení</h2>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Zavřít
          </button>
        </div>

        <form className="modal-body settings-form" onSubmit={handleSave}>
          <section className="settings-section">
            <h3 className="settings-heading">GitHub repozitář s obsahem</h3>

            <div className="form-grid">
              <label className="field">
                <span className="field-label">Vlastník (Owner)</span>
                <input
                  type="text"
                  className="text-input"
                  value={form.owner}
                  onChange={(e) => setForm({ ...form, owner: e.target.value })}
                  placeholder="vase-github-jmeno"
                  autoComplete="off"
                />
              </label>

              <label className="field">
                <span className="field-label">Repozitář</span>
                <input
                  type="text"
                  className="text-input"
                  value={form.repo}
                  onChange={(e) => setForm({ ...form, repo: e.target.value })}
                  placeholder="studijni-poznamky"
                  autoComplete="off"
                />
              </label>

              <label className="field">
                <span className="field-label">Větev (Branch)</span>
                <input
                  type="text"
                  className="text-input"
                  value={form.branch}
                  onChange={(e) => setForm({ ...form, branch: e.target.value })}
                  placeholder="main"
                  autoComplete="off"
                />
              </label>

              <label className="field">
                <span className="field-label">Složka s obsahem</span>
                <input
                  type="text"
                  className="text-input"
                  value={form.contentDir}
                  onChange={(e) => setForm({ ...form, contentDir: e.target.value })}
                  placeholder="decks"
                  autoComplete="off"
                />
              </label>
            </div>

            <label className="field">
              <span className="field-label">
                GitHub Personal Access Token (volitelné, pro soukromé repozitáře)
              </span>
              <div className="pat-row">
                <input
                  type={showPat ? 'text' : 'password'}
                  className="text-input"
                  value={form.pat}
                  onChange={(e) => setForm({ ...form, pat: e.target.value })}
                  placeholder="github_pat_…"
                  autoComplete="off"
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setShowPat((v) => !v)}
                >
                  {showPat ? 'Skrýt' : 'Zobrazit'}
                </button>
              </div>
              <span className="field-hint">
                Uloženo pouze lokálně v tomto prohlížeči. Použijte fine-grained PAT s oprávněním
                Read-only pro Contents.
              </span>
            </label>

            <div className="sync-action-row">
              <button
                type="button"
                className="btn btn-primary"
                disabled={isSyncing || !form.owner.trim() || !form.repo.trim()}
                onClick={() => void handleSaveAndSync()}
              >
                {isSyncing ? 'Synchronizuji…' : 'Synchronizovat z GitHubu'}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={
                  form.owner === DEFAULT_GITHUB_REPO.owner &&
                  form.repo === DEFAULT_GITHUB_REPO.repo &&
                  form.branch === DEFAULT_GITHUB_REPO.branch &&
                  form.contentDir === DEFAULT_GITHUB_REPO.contentDir
                }
                onClick={() =>
                  setForm({
                    ...form,
                    owner: DEFAULT_GITHUB_REPO.owner,
                    repo: DEFAULT_GITHUB_REPO.repo,
                    branch: DEFAULT_GITHUB_REPO.branch,
                    contentDir: DEFAULT_GITHUB_REPO.contentDir,
                  })
                }
              >
                Výchozí ({DEFAULT_GITHUB_REPO.owner}/{DEFAULT_GITHUB_REPO.repo})
              </button>
              <span className="sync-timestamp">
                Poslední synchronizace: {formatLastSynced(settings.lastSyncedAt)}
              </span>
            </div>

            {syncProgress.status !== 'idle' && (
              <div className={`settings-sync-status status-${syncProgress.status}`}>
                {syncProgress.message}
              </div>
            )}
          </section>

          <section className="settings-section">
            <h3 className="settings-heading">Předvolby čtení</h3>

            <label className="checkbox-field">
              <input
                type="checkbox"
                checked={form.autoMarkOnScroll}
                onChange={(e) => setForm({ ...form, autoMarkOnScroll: e.target.checked })}
              />
              <span>Automaticky označit odstavec jako přečtený po odscrollování</span>
            </label>

            <div className="form-grid">
              <label className="field">
                <span className="field-label">Řazení</span>
                <select
                  className="select-input"
                  value={form.orderMode}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      orderMode: e.target.value as AppSettings['orderMode'],
                    })
                  }
                >
                  <option value="by-subject">Podle předmětu</option>
                  <option value="interleaved">Prokládaně (střídavě)</option>
                </select>
              </label>

              <label className="field">
                <span className="field-label">Filtr</span>
                <select
                  className="select-input"
                  value={form.filterMode}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      filterMode: e.target.value as AppSettings['filterMode'],
                    })
                  }
                >
                  <option value="all">Zobrazit vše</option>
                  <option value="unread">Pouze nepřečtené</option>
                </select>
              </label>
            </div>
          </section>

          <div className="modal-footer">
            <button type="button" className="btn" onClick={onClose}>
              Zrušit
            </button>
            <button type="submit" className="btn btn-primary">
              Uložit nastavení
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
