import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import type { LocalProfileSettings, StoredDeck } from '../types';
import { renderStudyMarkdown } from '../utils/markdown';
import type { PublishPostInput } from '../sync/githubSync';

interface ComposePostModalProps {
  decks: StoredDeck[];
  profile: LocalProfileSettings;
  hasPat: boolean;
  defaultDeckId?: string;
  onPublish: (input: PublishPostInput, imageFile?: File | null) => Promise<void>;
  onOpenSettings: () => void;
  onOpenMyProfile: () => void;
  onClose: () => void;
}

export function ComposePostModal({
  decks,
  profile,
  hasPat,
  defaultDeckId = '',
  onPublish,
  onOpenSettings,
  onOpenMyProfile,
  onClose,
}: ComposePostModalProps) {
  const [postType, setPostType] = useState<'segment' | 'quiz'>('segment');
  const [targetDeckId, setTargetDeckId] = useState<string>(defaultDeckId);
  const [heading, setHeading] = useState('');
  const [body, setBody] = useState('');
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState<string[]>(['', '', '']);
  const [correctIndex, setCorrectIndex] = useState(0);
  const [explanation, setExplanation] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imageAlt, setImageAlt] = useState('');
  const [imageCaption, setImageCaption] = useState('');
  const [previewMode, setPreviewMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const imagePreviewUrl = useMemo(() => {
    if (!imageFile) return null;
    return URL.createObjectURL(imageFile);
  }, [imageFile]);

  useEffect(() => {
    return () => {
      if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    };
  }, [imagePreviewUrl]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const syncedDecks = useMemo(() => decks.filter((d) => !d.isSample), [decks]);
  const selectedDeck = useMemo(
    () => syncedDecks.find((d) => d.id === targetDeckId),
    [syncedDecks, targetDeckId]
  );

  const canWrite = hasPat && Boolean(profile.handle.trim());
  const previewHtml = useMemo(
    () => renderStudyMarkdown(postType === 'segment' ? body : question),
    [postType, body, question]
  );

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setError(null);
    if (file && file.size > 5 * 1024 * 1024) {
      setError('Obrázek nesmí být větší než 5 MB.');
      e.target.value = '';
      setImageFile(null);
      return;
    }
    setImageFile(file);
  };

  const clearImage = () => {
    setImageFile(null);
    setImageAlt('');
    setImageCaption('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleOptionChange = (idx: number, val: string) => {
    setOptions((prev) => prev.map((o, i) => (i === idx ? val : o)));
  };

  const addOption = () => {
    if (options.length >= 6) return;
    setOptions((prev) => [...prev, '']);
  };

  const removeOption = (idx: number) => {
    if (options.length <= 2) return;
    setOptions((prev) => prev.filter((_, i) => i !== idx));
    if (correctIndex >= idx && correctIndex > 0) {
      setCorrectIndex((c) => c - 1);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!canWrite) {
      setError('Nejprve nastavte GitHub PAT a svůj @handle.');
      return;
    }

    if (postType === 'segment') {
      if (!body.trim()) {
        setError('Vyplňte text příspěvku.');
        return;
      }
    } else {
      if (!question.trim()) {
        setError('Vyplňte znění kvízové otázky.');
        return;
      }
      const nonEmptyOptions = options.map((o) => o.trim()).filter(Boolean);
      if (nonEmptyOptions.length < 2) {
        setError('Zadejte alespoň dvě neprázdné možnosti odpovědi.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const cleanedOptions = options.map((o) => o.trim()).filter(Boolean);
      const safeCorrect =
        correctIndex < options.length && options[correctIndex]?.trim()
          ? Math.max(0, cleanedOptions.indexOf(options[correctIndex].trim()))
          : 0;

      await onPublish(
        {
          type: postType,
          deckId: selectedDeck?.id,
          deckSlug: selectedDeck?.slug,
          authorHandle: profile.handle,
          authorName: profile.displayName || `@${profile.handle}`,
          heading: heading.trim() || undefined,
          body: postType === 'segment' ? body.trim() : undefined,
          question: postType === 'quiz' ? question.trim() : undefined,
          options: postType === 'quiz' ? cleanedOptions : undefined,
          correctIndex: postType === 'quiz' ? safeCorrect : undefined,
          explanation: postType === 'quiz' ? explanation.trim() : undefined,
          imageAlt: imageAlt.trim() || undefined,
          imageCaption: imageCaption.trim() || undefined,
        },
        imageFile
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Publikování příspěvku selhalo.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Nový příspěvek"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="modal-panel modal-panel-wide">
        <div className="modal-header">
          <h2 className="modal-title">Nový příspěvek pro spolužáky</h2>
          <button type="button" className="btn btn-sm" onClick={onClose} disabled={submitting}>
            Zavřít
          </button>
        </div>

        <form className="modal-body settings-form" onSubmit={(e) => void handleSubmit(e)}>
          {!canWrite && (
            <div className="comment-setup-notice compose-setup-notice">
              <span>
                Pro publikování do repozitáře potřebujete GitHub PAT (
                <code>Contents: Read and write</code>) a nastavený <code>@handle</code>.
              </span>
              <div className="comment-setup-actions">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    onClose();
                    onOpenSettings();
                  }}
                >
                  Nastavení PAT
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    onClose();
                    onOpenMyProfile();
                  }}
                >
                  Můj profil
                </button>
              </div>
            </div>
          )}

          <div className="compose-type-row">
            <div className="segmented-tabs" role="tablist" aria-label="Typ příspěvku">
              <button
                type="button"
                role="tab"
                aria-selected={postType === 'segment'}
                className={`segmented-tab${postType === 'segment' ? ' is-active' : ''}`}
                onClick={() => setPostType('segment')}
              >
                Text / poznámka
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={postType === 'quiz'}
                className={`segmented-tab${postType === 'quiz' ? ' is-active' : ''}`}
                onClick={() => setPostType('quiz')}
              >
                Kvízová otázka
              </button>
            </div>

            <button
              type="button"
              className={`btn btn-sm${previewMode ? ' btn-active' : ''}`}
              onClick={() => setPreviewMode((v) => !v)}
            >
              {previewMode ? 'Upravit text' : 'Náhled'}
            </button>
          </div>

          <div className="form-grid">
            <label className="field">
              <span className="field-label">Kam zařadit</span>
              <select
                className="select-input"
                value={targetDeckId}
                onChange={(e) => setTargetDeckId(e.target.value)}
              >
                <option value="">
                  Osobní profil ({profile.handle ? `@${profile.handle}` : 'váš účet'})
                </option>
                {syncedDecks.map((deck) => (
                  <option key={deck.id} value={deck.id}>
                    Předmět: {deck.title}
                  </option>
                ))}
              </select>
              <span className="field-hint">
                {selectedDeck
                  ? `Uloží se do decks/${selectedDeck.slug}/posts/`
                  : `Uloží se do decks/_users/${profile.handle || '<handle>'}/posts/`}
              </span>
            </label>

            <label className="field">
              <span className="field-label">Nadpis (volitelné)</span>
              <input
                type="text"
                className="text-input"
                value={heading}
                onChange={(e) => setHeading(e.target.value)}
                placeholder="Např. Rychlý tahák k impedance"
                maxLength={140}
              />
            </label>
          </div>

          {postType === 'segment' ? (
            <label className="field">
              <span className="field-label">Text příspěvku (Markdown + LaTeX $…$ / $$…$$)</span>
              {previewMode ? (
                <div
                  className="compose-preview item-body"
                  dangerouslySetInnerHTML={{
                    __html: previewHtml || '<p><em>Zatím prázdné…</em></p>',
                  }}
                />
              ) : (
                <textarea
                  className="note-textarea compose-textarea"
                  rows={6}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Napište vysvětlení, mnemotechnickou pomůcku, vzorec $E = mc^2$ nebo poznámku z přednášky…"
                />
              )}
            </label>
          ) : (
            <>
              <label className="field">
                <span className="field-label">Otázka (Markdown + LaTeX)</span>
                {previewMode ? (
                  <div
                    className="compose-preview quiz-question"
                    dangerouslySetInnerHTML={{
                      __html: previewHtml || '<p><em>Zatím prázdné…</em></p>',
                    }}
                  />
                ) : (
                  <textarea
                    className="note-textarea"
                    rows={3}
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Formulujte kvízovou otázku pro spolužáky…"
                  />
                )}
              </label>

              <div className="field">
                <span className="field-label">
                  Možnosti odpovědi (označte správnou)
                </span>
                <div className="compose-options-list">
                  {options.map((opt, idx) => (
                    <div key={idx} className="compose-option-row">
                      <input
                        type="radio"
                        name="correctOption"
                        checked={correctIndex === idx}
                        onChange={() => setCorrectIndex(idx)}
                        aria-label={`Označit možnost ${idx + 1} jako správnou`}
                      />
                      <input
                        type="text"
                        className="text-input"
                        value={opt}
                        onChange={(e) => handleOptionChange(idx, e.target.value)}
                        placeholder={`Možnost ${String.fromCharCode(65 + idx)}`}
                      />
                      {options.length > 2 && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => removeOption(idx)}
                        >
                          Odebrat
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                {options.length < 6 && (
                  <button
                    type="button"
                    className="text-action compose-add-option"
                    onClick={addOption}
                  >
                    + Přidat další možnost
                  </button>
                )}
              </div>

              <label className="field">
                <span className="field-label">Vysvětlení odpovědi (volitelné)</span>
                <textarea
                  className="note-textarea"
                  rows={2}
                  value={explanation}
                  onChange={(e) => setExplanation(e.target.value)}
                  placeholder="Proč je tato odpověď správná?"
                />
              </label>
            </>
          )}

          <div className="compose-image-box">
            <div className="compose-image-header">
              <span className="field-label">Obrázek / fotka poznámek (volitelné, max 5 MB)</span>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                onChange={handleFileChange}
              />
            </div>

            {imagePreviewUrl && imageFile && (
              <div className="compose-image-preview">
                <img src={imagePreviewUrl} alt={imageAlt || 'Náhled obrázku'} />
                <div className="form-grid">
                  <label className="field">
                    <span className="field-label">Popisek obrázku</span>
                    <input
                      type="text"
                      className="text-input"
                      value={imageCaption}
                      onChange={(e) => setImageCaption(e.target.value)}
                      placeholder="Obr. vlastní poznámky…"
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Alt text</span>
                    <input
                      type="text"
                      className="text-input"
                      value={imageAlt}
                      onChange={(e) => setImageAlt(e.target.value)}
                      placeholder="Stručný popis schématu"
                    />
                  </label>
                </div>
                <button type="button" className="btn btn-sm" onClick={clearImage}>
                  Odstranit obrázek
                </button>
              </div>
            )}
          </div>

          {error && <div className="inline-error-box">{error}</div>}

          <div className="modal-footer">
            <button type="button" className="btn" onClick={onClose} disabled={submitting}>
              Zrušit
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting || !canWrite}
            >
              {submitting ? 'Publikuji na GitHub…' : 'Publikovat příspěvek'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
