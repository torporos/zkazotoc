import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  ItemNote,
  ItemProgress,
  PublicComment,
  StoredDeck,
  StoredImage,
  UserPost,
  UserProfile,
} from '../types';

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
  comments: {
    key: string;
    value: PublicComment;
    indexes: { 'by-item': string; 'by-deck': string };
  };
  posts: {
    key: string;
    value: UserPost;
    indexes: { 'by-deck': string; 'by-author': string };
  };
  profiles: {
    key: string;
    value: UserProfile;
  };
}

const DB_NAME = 'scrolltext-db';
const DB_VERSION = 2;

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
        if (!db.objectStoreNames.contains('comments')) {
          const commentsStore = db.createObjectStore('comments', { keyPath: 'id' });
          commentsStore.createIndex('by-item', 'itemKey');
          commentsStore.createIndex('by-deck', 'deckId');
        }
        if (!db.objectStoreNames.contains('posts')) {
          const postsStore = db.createObjectStore('posts', { keyPath: 'id' });
          postsStore.createIndex('by-deck', 'deckId');
          postsStore.createIndex('by-author', 'authorHandle');
        }
        if (!db.objectStoreNames.contains('profiles')) {
          db.createObjectStore('profiles', { keyPath: 'handle' });
        }
      },
    });
  }
  return dbPromise;
}

export function makeItemKey(deckId: string, itemId: string): string {
  return `${deckId}::${itemId}`;
}

export function makePostKey(postId: string): string {
  return `post::${postId}`;
}

export function makePostImageScope(post: Pick<UserPost, 'deckId' | 'authorHandle'>): string {
  return post.deckId ? post.deckId : `_user:${post.authorHandle}`;
}

export function makeImageKey(deckId: string, src: string): string {
  return `${deckId}::${src}`;
}

// Decks
export async function getAllDecks(): Promise<StoredDeck[]> {
  const db = await getDB();
  const decks = await db.getAll('decks');
  return decks.sort((a, b) => a.title.localeCompare(b.title, 'cs'));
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

export async function getAllImages(): Promise<StoredImage[]> {
  const db = await getDB();
  return db.getAll('images');
}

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

// Public Comments
export async function getAllCommentsList(): Promise<PublicComment[]> {
  const db = await getDB();
  const list = await db.getAll('comments');
  return list.sort((a, b) => a.createdAt - b.createdAt);
}

export function groupCommentsByItemKey(
  comments: PublicComment[]
): Record<string, PublicComment[]> {
  const grouped: Record<string, PublicComment[]> = {};
  const sorted = [...comments].sort((a, b) => a.createdAt - b.createdAt);
  for (const comment of sorted) {
    if (!grouped[comment.itemKey]) {
      grouped[comment.itemKey] = [];
    }
    grouped[comment.itemKey].push(comment);
  }
  return grouped;
}

export async function getAllComments(): Promise<Record<string, PublicComment[]>> {
  const list = await getAllCommentsList();
  return groupCommentsByItemKey(list);
}

export async function saveComment(comment: PublicComment): Promise<void> {
  const db = await getDB();
  await db.put('comments', comment);
}

export async function deleteLocalComment(commentId: string): Promise<void> {
  const db = await getDB();
  await db.delete('comments', commentId);
}

// User Posts
export async function getAllPosts(): Promise<UserPost[]> {
  const db = await getDB();
  const list = await db.getAll('posts');
  return list.sort((a, b) => b.createdAt - a.createdAt);
}

export async function savePost(post: UserPost): Promise<void> {
  const db = await getDB();
  await db.put('posts', post);
}

export async function deleteLocalPost(postId: string): Promise<void> {
  const db = await getDB();
  await db.delete('posts', postId);
}

// User Profiles
export async function getAllProfiles(): Promise<UserProfile[]> {
  const db = await getDB();
  const list = await db.getAll('profiles');
  return list.sort((a, b) => a.displayName.localeCompare(b.displayName, 'cs'));
}

export async function saveProfile(profile: UserProfile): Promise<void> {
  const db = await getDB();
  await db.put('profiles', profile);
}

// Atomic Sync Commit (preserves enabled flags & avoids wiping unchanged cached blobs)
export async function applySyncedState(payload: {
  decks: StoredDeck[];
  images: StoredImage[];
  keepImageKeys: Set<string>;
  comments: PublicComment[];
  posts: UserPost[];
  profiles: UserProfile[];
}): Promise<void> {
  const db = await getDB();
  const existingDecks = await db.getAll('decks');
  const existingEnabledMap = new Map(existingDecks.map((d) => [d.id, d.enabled]));

  const tx = db.transaction(['decks', 'images', 'comments', 'posts', 'profiles'], 'readwrite');
  const deckStore = tx.objectStore('decks');
  const imageStore = tx.objectStore('images');
  const commentStore = tx.objectStore('comments');
  const postStore = tx.objectStore('posts');
  const profileStore = tx.objectStore('profiles');

  // Decks
  await deckStore.clear();
  for (const deck of payload.decks) {
    const preservedEnabled = existingEnabledMap.has(deck.id)
      ? existingEnabledMap.get(deck.id)!
      : true;
    await deckStore.put({ ...deck, enabled: preservedEnabled });
  }

  // Images: delete obsolete keys, upsert fetched/updated blobs
  const existingImgKeys = await imageStore.getAllKeys();
  for (const key of existingImgKeys) {
    if (!payload.keepImageKeys.has(key)) {
      await imageStore.delete(key);
    }
  }
  for (const img of payload.images) {
    await imageStore.put(img);
  }

  // Comments
  await commentStore.clear();
  for (const comment of payload.comments) {
    await commentStore.put(comment);
  }

  // Posts
  await postStore.clear();
  for (const post of payload.posts) {
    await postStore.put(post);
  }

  // Profiles
  await profileStore.clear();
  for (const profile of payload.profiles) {
    await profileStore.put(profile);
  }

  await tx.done;
}
