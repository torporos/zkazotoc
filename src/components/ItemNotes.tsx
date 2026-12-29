import { useState, type FormEvent, type KeyboardEvent } from 'react';
import type { ItemNote } from '../types';

interface ItemNotesProps {
  notes: ItemNote[];
  onAddNote: (text: string) => Promise<void>;
  onUpdateNote: (noteId: string, text: string) => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
}

function formatTimestamp(ts: number): string {
  try {
    return new Intl.DateTimeFormat('cs-CZ', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleString('cs-CZ');
  }
}

export function ItemNotes({ notes, onAddNote, onUpdateNote, onDeleteNote }: ItemNotesProps) {
  const [draft, setDraft] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');

  const submitDraft = async () => {
    const trimmed = draft.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    try {
      await onAddNote(trimmed);
      setDraft('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitDraft();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      void submitDraft();
    }
  };

  const startEdit = (note: ItemNote) => {
    setEditingId(note.id);
    setEditText(note.text);
  };

  const saveEdit = async (noteId: string) => {
    const trimmed = editText.trim();
    if (!trimmed) return;
    await onUpdateNote(noteId, trimmed);
    setEditingId(null);
    setEditText('');
  };

  return (
    <div className="notes-section" aria-label="Osobní poznámky">
      {notes.length > 0 && (
        <ul className="notes-list">
          {notes.map((note) => (
            <li key={note.id} className="note-entry">
              {editingId === note.id ? (
                <div className="note-edit-box">
                  <textarea
                    className="note-textarea"
                    rows={2}
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    aria-label="Upravit poznámku"
                  />
                  <div className="note-edit-actions">
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => void saveEdit(note.id)}
                    >
                      Uložit
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setEditingId(null)}
                    >
                      Zrušit
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="note-text">{note.text}</div>
                  <div className="note-meta">
                    <span className="note-time">
                      {formatTimestamp(note.createdAt)}
                      {note.updatedAt > note.createdAt + 1000 ? ' (upraveno)' : ''}
                    </span>
                    <div className="note-actions">
                      <button
                        type="button"
                        className="text-action"
                        onClick={() => startEdit(note)}
                      >
                        Upravit
                      </button>
                      <button
                        type="button"
                        className="text-action"
                        onClick={() => void onDeleteNote(note.id)}
                      >
                        Smazat
                      </button>
                    </div>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      <form className="note-form" onSubmit={handleSubmit}>
        <textarea
          className="note-textarea"
          rows={2}
          placeholder="Napište vlastní poznámku nebo komentář k této části…"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          aria-label="Přidat poznámku"
        />
        <div className="note-form-footer">
          <span className="note-hint">Uloženo lokálně · přežije synchronizaci z GitHubu</span>
          <button
            type="submit"
            className="btn btn-sm"
            disabled={!draft.trim() || submitting}
          >
            Přidat poznámku
          </button>
        </div>
      </form>
    </div>
  );
}
