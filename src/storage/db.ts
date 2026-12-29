import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { ItemNote, ItemProgress, StoredDeck, StoredImage } from '../types';

interface ScrollTextDB extends DBSchema {
  decks: {
    key: string;
    value: StoredDeck;
  };
  images: {
    key: string;
    value: StoredImage;
    indexes: { 'by-deck': string };
  };
  progress: {
    key: string;
    value: ItemProgress;
    indexes: { 'by-deck': string };
  };
  notes: {
    key: string;
    value: ItemNote;
    indexes: { 'by-item': string; 'by-deck': string };
  };
}

const DB_NAME = 'scrolltext-db';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<ScrollTextDB>> | null = null;

function getDB(): Promise<IDBPDatabase<ScrollTextDB>> {
  if (!dbPromise) {
    dbPromise = openDB<ScrollTextDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('decks')) {
          db.createObjectStore('decks', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('images')) {
          const imageStore = db.createObjectStore('images', { keyPath: 'key' });
          imageStore.createIndex('by-deck', 'deckId');
        }
        if (!db.objectStoreNames.contains('progress')) {
          const progressStore = db.createObjectStore('progress', { keyPath: 'key' });
          progressStore.createIndex('by-deck', 'deckId');
        }
        if (!db.objectStoreNames.contains('notes')) {
          const notesStore = db.createObjectStore('notes', { keyPath: 'id' });
          notesStore.createIndex('by-item', 'itemKey');
          notesStore.createIndex('by-deck', 'deckId');
        }
      },
    });
  }
  return dbPromise;
}

export function makeItemKey(deckId: string, itemId: string): string {
  return `${deckId}::${itemId}`;
}

export function makeImageKey(deckId: string, src: string): string {
  return `${deckId}::${src}`;
}

// Decks
export async function getAllDecks(): Promise<StoredDeck[]> {
  const db = await getDB();
  const decks = await db.getAll('decks');
  return decks.sort((a, b) => a.title.localeCompare(b.title));
}

export async function saveDeck(deck: StoredDeck): Promise<void> {
  const db = await getDB();
  await db.put('decks', deck);
}

export async function setDeckEnabled(deckId: string, enabled: boolean): Promise<void> {
  const db = await getDB();
  const existing = await db.get('decks', deckId);
  if (existing) {
    await db.put('decks', { ...existing, enabled });
  }
}

export async function deleteDeckAndImages(deckId: string): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['decks', 'images'], 'readwrite');
  await tx.objectStore('decks').delete(deckId);
  const imgKeys = await tx.objectStore('images').index('by-deck').getAllKeys(deckId);
  for (const key of imgKeys) {
    await tx.objectStore('images').delete(key);
  }
  await tx.done;
}

export async function replaceSyncedDecks(
  newDecks: StoredDeck[],
  newImages: StoredImage[]
): Promise<void> {
  const db = await getDB();
  const existingDecks = await db.getAll('decks');
  const existingEnabledMap = new Map(existingDecks.map((d) => [d.id, d.enabled]));

  const tx = db.transaction(['decks', 'images'], 'readwrite');
  const deckStore = tx.objectStore('decks');
  const imageStore = tx.objectStore('images');

  // Clear old decks and cached images (sample deck is automatically replaced)
  await deckStore.clear();
  await imageStore.clear();

  for (const deck of newDecks) {
    const preservedEnabled = existingEnabledMap.has(deck.id)
      ? existingEnabledMap.get(deck.id)!
      : true;
    await deckStore.put({ ...deck, enabled: preservedEnabled });
  }

  for (const img of newImages) {
    await imageStore.put(img);
  }

  await tx.done;
}

// Images
export async function saveImage(image: StoredImage): Promise<void> {
  const db = await getDB();
  await db.put('images', image);
}

export async function getImageBlob(deckId: string, src: string): Promise<Blob | undefined> {
  const db = await getDB();
  const record = await db.get('images', makeImageKey(deckId, src));
  return record?.blob;
}

// Progress
export async function getAllProgress(): Promise<Record<string, ItemProgress>> {
  const db = await getDB();
  const list = await db.getAll('progress');
  const map: Record<string, ItemProgress> = {};
  for (const item of list) {
    map[item.key] = item;
  }
  return map;
}

export async function saveItemProgress(progress: ItemProgress): Promise<void> {
  const db = await getDB();
  await db.put('progress', progress);
}

export async function resetDeckProgress(deckId: string): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('progress', 'readwrite');
  const keys = await tx.store.index('by-deck').getAllKeys(deckId);
  for (const key of keys) {
    await tx.store.delete(key);
  }
  await tx.done;
}

// Notes / Comments
export async function getAllNotes(): Promise<Record<string, ItemNote[]>> {
  const db = await getDB();
  const list = await db.getAll('notes');
  list.sort((a, b) => a.createdAt - b.createdAt);
  const grouped: Record<string, ItemNote[]> = {};
  for (const note of list) {
    if (!grouped[note.itemKey]) {
      grouped[note.itemKey] = [];
    }
    grouped[note.itemKey].push(note);
  }
  return grouped;
}

export async function addNote(deckId: string, itemId: string, text: string): Promise<ItemNote> {
  const db = await getDB();
  const now = Date.now();
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `note-${now}-${Math.random().toString(36).slice(2, 9)}`;

  const note: ItemNote = {
    id,
    itemKey: makeItemKey(deckId, itemId),
    deckId,
    itemId,
    text: text.trim(),
    createdAt: now,
    updatedAt: now,
  };
  await db.put('notes', note);
  return note;
}

export async function updateNote(noteId: string, text: string): Promise<ItemNote | null> {
  const db = await getDB();
  const existing = await db.get('notes', noteId);
  if (!existing) return null;
  const updated: ItemNote = {
    ...existing,
    text: text.trim(),
    updatedAt: Date.now(),
  };
  await db.put('notes', updated);
  return updated;
}

export async function deleteNote(noteId: string): Promise<void> {
  const db = await getDB();
  await db.delete('notes', noteId);
}
