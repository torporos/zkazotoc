import { useEffect, useState } from 'react';
import type { ItemNote, ItemProgress, StoredDeck } from '../types';
import { computeSubjectStats } from '../utils/feed';

interface SubjectsModalProps {
  decks: StoredDeck[];
  progressMap: Record<string, ItemProgress>;
  notesMap: Record<string, ItemNote[]>;
  onToggleDeck: (deckId: string, enabled: boolean) => void;
  onResetDeck: (deckId: string) => void;
  onClose: () => void;
}

export function SubjectsModal({
  decks,
  progressMap,
  notesMap,
  onToggleDeck,
  onResetDeck,
  onClose,
}: SubjectsModalProps) {
  const [confirmResetId, setConfirmResetId] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const allStats = decks.map((deck) => ({
    deck,
    stats: computeSubjectStats(deck, progressMap, notesMap),
  }));

  const totalItems = allStats.reduce((sum, s) => sum + s.stats.totalItems, 0);
  const completedItems = allStats.reduce((sum, s) => sum + s.stats.completedItems, 0);
  const answeredQuizzes = allStats.reduce((sum, s) => sum + s.stats.answeredQuizzes, 0);
  const correctQuizzes = allStats.reduce((sum, s) => sum + s.stats.correctQuizzes, 0);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Předměty a statistiky studia"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <h2 className="modal-title">Předměty a statistiky studia</h2>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Zavřít
          </button>
        </div>

        <div className="modal-body">
          {decks.length === 0 ? (
            <p className="empty-copy">
              Zatím nejsou načteny žádné předměty. Otevřete Nastavení a připojte svůj GitHub
              repozitář.
            </p>
          ) : (
            <>
              <div className="stats-summary-bar">
                <div>
                  <span className="stat-label">Celkový postup</span>
                  <span className="stat-value">
                    {completedItems} / {totalItems} položek (
                    {totalItems > 0 ? Math.round((completedItems / totalItems) * 100) : 0} %)
                  </span>
                </div>
                {answeredQuizzes > 0 && (
                  <div>
                    <span className="stat-label">Úspěšnost kvízů</span>
                    <span className="stat-value">
                      {correctQuizzes} / {answeredQuizzes} (
                      {Math.round((correctQuizzes / answeredQuizzes) * 100)} %)
                    </span>
                  </div>
                )}
              </div>

              <ul className="subject-list">
                {allStats.map(({ deck, stats }) => {
                  const completionPct =
                    stats.totalItems > 0
                      ? Math.round((stats.completedItems / stats.totalItems) * 100)
                      : 0;
                  const quizCorrectPct =
                    stats.totalQuizzes > 0
                      ? Math.round((stats.correctQuizzes / stats.totalQuizzes) * 100)
                      : 0;

                  return (
                    <li key={deck.id} className="subject-row">
                      <div className="subject-row-top">
                        <label className="subject-toggle-label">
                          <input
                            type="checkbox"
                            className="subject-checkbox"
                            checked={deck.enabled}
                            onChange={(e) => onToggleDeck(deck.id, e.target.checked)}
                          />
                          <span className="subject-name">
                            {deck.title}
                            {deck.isSample && (
                              <span className="subject-tag">Ukázka</span>
                            )}
                          </span>
                        </label>

                        <span className="subject-progress-count">
                          {stats.completedItems} / {stats.totalItems} položek ({completionPct} %)
                        </span>
                      </div>

                      <div className="progress-track" aria-hidden="true">
                        <div
                          className="progress-fill"
                          style={{ width: `${completionPct}%` }}
                        />
                      </div>

                      <div className="subject-stats-grid">
                        <span>
                          Odstavce: {stats.readSegments}/{stats.totalSegments}
                        </span>
                        {stats.totalQuizzes > 0 && (
                          <span>
                            Kvízy: {stats.answeredQuizzes}/{stats.totalQuizzes} zodpovězeno
                          </span>
                        )}
                        {stats.accuracyPercent !== null && (
                          <span>
                            Úspěšnost: {stats.accuracyPercent} % ({stats.correctQuizzes}/
                            {stats.answeredQuizzes})
                          </span>
                        )}
                        {stats.firstTryPercent !== null && (
                          <span>
                            Napoprvé: {stats.firstTryPercent} % ({stats.firstTryCorrectQuizzes}/
                            {stats.answeredQuizzes})
                          </span>
                        )}
                        {stats.totalQuizzes > 0 && stats.answeredQuizzes > 0 && (
                          <span>Zvládnuto: {quizCorrectPct} %</span>
                        )}
                        {stats.noteCount > 0 && <span>Poznámky: {stats.noteCount}</span>}
                      </div>

                      <div className="subject-row-actions">
                        {confirmResetId === deck.id ? (
                          <div className="confirm-inline">
                            <span className="confirm-text">
                              Vynulovat postup čtení a kvízů? (Poznámky zůstanou zachovány.)
                            </span>
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              onClick={() => {
                                onResetDeck(deck.id);
                                setConfirmResetId(null);
                              }}
                            >
                              Potvrdit
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => setConfirmResetId(null)}
                            >
                              Zrušit
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={stats.completedItems === 0 && stats.answeredQuizzes === 0}
                            onClick={() => setConfirmResetId(deck.id)}
                          >
                            Vynulovat postup
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
