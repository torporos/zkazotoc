import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { AppSettings, LocalProfileSettings } from '../types';
import { PAT_REQUEST_EMAIL } from '../storage/settings';
import { buildGitHubPatCreationUrl, sanitizeHandle } from '../utils/format';

interface AccessRequestModalProps {
  settings: AppSettings;
  initialTab?: 'request' | 'activate';
  onSaveLocalIdentity: (profile: LocalProfileSettings) => void;
  onActivateAccess: (
    pat: string,
    profile: LocalProfileSettings,
    publishProfile: boolean
  ) => Promise<void>;
  onClose: () => void;
}

export function AccessRequestModal({
  settings,
  initialTab,
  onSaveLocalIdentity,
  onActivateAccess,
  onClose,
}: AccessRequestModalProps) {
  const [tab, setTab] = useState<'request' | 'activate'>(
    initialTab ?? (settings.pat.trim() ? 'activate' : 'request')
  );
  const [displayName, setDisplayName] = useState(settings.profile.displayName);
  const [handle, setHandle] = useState(settings.profile.handle);
  const [handleManuallyEdited, setHandleManuallyEdited] = useState(
    Boolean(settings.profile.handle.trim())
  );
  const [verificationMsg, setVerificationMsg] = useState('');
  const [pat, setPat] = useState(settings.pat);
  const [showPat, setShowPat] = useState(false);
  const [publishProfile, setPublishProfile] = useState(true);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose, busy]);

  const effectiveHandle = useMemo(() => sanitizeHandle(handle), [handle]);

  const handleNameChange = (nextName: string) => {
    setDisplayName(nextName);
    if (!handleManuallyEdited) {
      setHandle(sanitizeHandle(nextName));
    }
  };

  const handleHandleChange = (nextHandle: string) => {
    setHandleManuallyEdited(true);
    setHandle(nextHandle);
  };

  const emailSubject = useMemo(
    () => `Zkázotoč – žádost o PAT (@${effectiveHandle || 'novy-uzivatel'})`,
    [effectiveHandle]
  );

  const ownerPatCreationUrl = useMemo(
    () =>
      buildGitHubPatCreationUrl({
        owner: settings.owner,
        repo: settings.repo,
        handle: effectiveHandle,
        displayName,
      }),
    [settings.owner, settings.repo, effectiveHandle, displayName]
  );

  const emailBody = useMemo(() => {
    const lines = [
      'Ahoj,',
      '',
      'žádám o přístupový token (PAT) pro Zkázotoč:',
      `• Jméno: ${displayName.trim() || '(neuvedeno)'}`,
      `• Požadovaný @handle: @${effectiveHandle || '(neuvedeno)'}`,
      `• Repozitář: ${settings.owner}/${settings.repo}`,
      '',
      'Ověřovací zpráva:',
      verificationMsg.trim() || '(doplňte krátkou zprávu, podle které vás poznám)',
      '',
      '---',
      `Rychlý odkaz pro správce (předvyplní název, popis, platnost 90 dní a Contents: write — stačí vybrat repozitář „${settings.repo}“ a kliknout Generate token):`,
      ownerPatCreationUrl,
    ];
    return lines.join('\n');
  }, [displayName, effectiveHandle, settings.owner, settings.repo, verificationMsg, ownerPatCreationUrl]);

  const mailtoHref = useMemo(() => {
    const params = new URLSearchParams({
      subject: emailSubject,
      body: emailBody,
    });
    return `mailto:${PAT_REQUEST_EMAIL}?${params.toString().replace(/\+/g, '%20')}`;
  }, [emailSubject, emailBody]);

  const gmailHref = useMemo(() => {
    const params = new URLSearchParams({
      view: 'cm',
      fs: '1',
      to: PAT_REQUEST_EMAIL,
      su: emailSubject,
      body: emailBody,
    });
    return `https://mail.google.com/mail/?${params.toString()}`;
  }, [emailSubject, emailBody]);

  const persistIdentityLocally = (): LocalProfileSettings | null => {
    if (!effectiveHandle) {
      setErrorMsg('Nejprve vyplňte své jméno nebo @handle.');
      return null;
    }
    const nextProfile: LocalProfileSettings = {
      ...settings.profile,
      handle: effectiveHandle,
      displayName: displayName.trim() || `@${effectiveHandle}`,
    };
    onSaveLocalIdentity(nextProfile);
    return nextProfile;
  };

  const validateRequestFields = (): boolean => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!persistIdentityLocally()) return false;
    if (verificationMsg.trim().length < 5) {
      setErrorMsg(
        'Napište prosím krátkou ověřovací zprávu (alespoň pár slov, podle kterých vás správce pozná).'
      );
      return false;
    }
    return true;
  };

  const handleOpenGmail = () => {
    if (!validateRequestFields()) return;
    window.open(gmailHref, '_blank', 'noopener,noreferrer');
    setStatusMsg(
      `Otevřen koncept v Gmailu pro ${PAT_REQUEST_EMAIL}. Vaše identita @${effectiveHandle} byla uložena lokálně.`
    );
  };

  const handleOpenMailto = () => {
    if (!validateRequestFields()) return;
    window.location.href = mailtoHref;
    setStatusMsg(
      `Otevřen e-mailový klient pro ${PAT_REQUEST_EMAIL}. Vaše identita @${effectiveHandle} byla uložena lokálně.`
    );
  };

  const handleCopyRequest = async () => {
    if (!validateRequestFields()) return;
    const fullText = `Komu: ${PAT_REQUEST_EMAIL}\nPředmět: ${emailSubject}\n\n${emailBody}`;
    try {
      await navigator.clipboard.writeText(fullText);
      setStatusMsg(
        `Text žádosti zkopírován do schránky. Pošlete jej na ${PAT_REQUEST_EMAIL} (vaše identita @${effectiveHandle} je uložena).`
      );
    } catch {
      setErrorMsg('Nepodařilo se zkopírovat do schránky. Zkopírujte prosím text z náhledu níže.');
    }
  };

  const handleActivateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    const nextProfile = persistIdentityLocally();
    if (!nextProfile) return;
    if (!pat.trim()) {
      setErrorMsg('Vložte prosím Personal Access Token (PAT), který vám správce poslal.');
      return;
    }
    setBusy(true);
    try {
      await onActivateAccess(pat.trim(), nextProfile, publishProfile);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Aktivace přístupu se nezdařila.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Získat @handle a přístupový token (PAT)"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="modal-panel modal-panel-wide">
        <div className="modal-header">
          <h2 className="modal-title">Získat @handle a přístup (PAT)</h2>
          <button type="button" className="btn btn-sm" onClick={onClose} disabled={busy}>
            Zavřít
          </button>
        </div>

        <div className="modal-body settings-form">
          <section className="settings-section">
            <h3 className="settings-heading">1. Vaše identita (@handle)</h3>
            <div className="form-grid">
              <label className="field">
                <span className="field-label">Jméno nebo přezdívka</span>
                <input
                  type="text"
                  className="text-input"
                  value={displayName}
                  onChange={(e) => handleNameChange(e.target.value)}
                  placeholder="Např. Jan Novák"
                  autoFocus
                />
              </label>

              <label className="field">
                <span className="field-label">@handle (generuje se automaticky)</span>
                <input
                  type="text"
                  className="text-input"
                  value={handle}
                  onChange={(e) => handleHandleChange(e.target.value)}
                  placeholder="jan-novak"
                />
                <span className="field-hint">
                  {effectiveHandle
                    ? `Váš veřejný profil: @${effectiveHandle}`
                    : 'Pouze písmena bez diakritiky, čísla, - nebo _'}
                </span>
              </label>
            </div>
          </section>

          <section className="settings-section">
            <div className="compose-type-row">
              <div className="segmented-tabs" role="tablist" aria-label="Způsob získání přístupu">
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'request'}
                  className={`segmented-tab${tab === 'request' ? ' is-active' : ''}`}
                  onClick={() => {
                    setTab('request');
                    setErrorMsg(null);
                  }}
                >
                  2. Požádat o PAT e-mailem
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'activate'}
                  className={`segmented-tab${tab === 'activate' ? ' is-active' : ''}`}
                  onClick={() => {
                    setTab('activate');
                    setErrorMsg(null);
                  }}
                >
                  2. Už mám PAT (vložit)
                </button>
              </div>
            </div>

            {tab === 'request' ? (
              <div className="access-request-pane">
                <p className="field-hint access-intro">
                  Žádost se odešle na <strong>{PAT_REQUEST_EMAIL}</strong>. Připojte krátkou
                  ověřovací zprávu (např. ze kterého jste kroužku nebo přezdívku ze skupiny), aby
                  vám správce mohl přístup potvrdit a poslat PAT.
                </p>

                <label className="field">
                  <span className="field-label">Krátká ověřovací zpráva (povinné)</span>
                  <textarea
                    className="note-textarea"
                    rows={3}
                    value={verificationMsg}
                    onChange={(e) => setVerificationMsg(e.target.value)}
                    placeholder="Např. Ahoj, tady Honza z kroužku 2 (sedím vzadu na LPZ), prosím o PAT pro Zkázotoč."
                  />
                </label>

                <div className="access-preview-box">
                  <div className="access-preview-meta">
                    <span>
                      <strong>Komu:</strong> {PAT_REQUEST_EMAIL}
                    </span>
                    <span>
                      <strong>Předmět:</strong> {emailSubject}
                    </span>
                  </div>
                  <pre className="access-preview-body">{emailBody}</pre>
                </div>

                <div className="access-send-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleOpenGmail}
                  >
                    Odeslat přes Gmail
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={handleOpenMailto}
                  >
                    Otevřít v e-mailovém klientu
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void handleCopyRequest()}
                  >
                    Zkopírovat text žádosti
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={(e) => void handleActivateSubmit(e)}>
                <label className="field">
                  <span className="field-label">GitHub Personal Access Token (PAT)</span>
                  <div className="pat-row">
                    <input
                      type={showPat ? 'text' : 'password'}
                      className="text-input"
                      value={pat}
                      onChange={(e) => setPat(e.target.value)}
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
                    Token zůstane uložený pouze lokálně ve vašem prohlížeči.
                  </span>
                </label>

                <label className="checkbox-field">
                  <input
                    type="checkbox"
                    checked={publishProfile}
                    onChange={(e) => setPublishProfile(e.target.checked)}
                  />
                  <span>
                    Rovnou zveřejnit můj profil <code>@{effectiveHandle || 'handle'}</code> pro
                    spolužáky
                  </span>
                </label>

                <div className="modal-footer">
                  <button type="button" className="btn" onClick={onClose} disabled={busy}>
                    Zrušit
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={busy}>
                    {busy ? 'Aktivuji přístup…' : 'Aktivovat přístup'}
                  </button>
                </div>
              </form>
            )}
          </section>

          {statusMsg && <div className="settings-sync-status status-success">{statusMsg}</div>}
          {errorMsg && <div className="inline-error-box">{errorMsg}</div>}
        </div>
      </div>
    </div>
  );
}
