export interface ImageSpec {
  src: string;
  alt: string;
  caption?: string;
}

export interface SegmentItem {
  id: string;
  type: 'segment';
  heading?: string;
  body: string;
  image?: ImageSpec;
}

export interface QuizItem {
  id: string;
  type: 'quiz';
  heading?: string;
  question: string;
  image?: ImageSpec;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export type DeckItem = SegmentItem | QuizItem;

export interface Deck {
  id: string;
  title: string;
  items: DeckItem[];
}

export interface StoredDeck {
  id: string;
  slug: string;
  title: string;
  items: DeckItem[];
  enabled: boolean;
  isSample: boolean;
  syncedAt: number;
}

export interface StoredImage {
  key: string; // `${deckId}::${src}`
  deckId: string;
  src: string;
  blob: Blob;
}

export interface ItemProgress {
  key: string; // `${deckId}::${itemId}`
  deckId: string;
  itemId: string;
  read: boolean;
  selectedOption?: number;
  firstAttemptCorrect?: boolean;
  attempts: number;
  correctAttempts: number;
  updatedAt: number;
}

export interface ItemNote {
  id: string;
  itemKey: string; // `${deckId}::${itemId}`
  deckId: string;
  itemId: string;
  text: string;
  createdAt: number;
  updatedAt: number;
}

export type ThemeMode = 'light' | 'dark';
export type OrderMode = 'by-subject' | 'interleaved';
export type FilterMode = 'all' | 'unread';

export interface AppSettings {
  owner: string;
  repo: string;
  branch: string;
  contentDir: string;
  pat: string;
  theme: ThemeMode;
  orderMode: OrderMode;
  filterMode: FilterMode;
  autoMarkOnScroll: boolean;
  lastSyncedAt: number | null;
}

export interface SyncProgress {
  status: 'idle' | 'syncing' | 'success' | 'error';
  message: string;
  current: number;
  total: number;
}

export interface SubjectStats {
  deckId: string;
  totalItems: number;
  completedItems: number;
  totalSegments: number;
  readSegments: number;
  totalQuizzes: number;
  answeredQuizzes: number;
  correctQuizzes: number;
  firstTryCorrectQuizzes: number;
  totalAttempts: number;
  correctAttempts: number;
  accuracyPercent: number | null;
  firstTryPercent: number | null;
  noteCount: number;
}

export interface FeedEntry {
  key: string; // `${deckId}::${itemId}`
  deckId: string;
  deckTitle: string;
  item: DeckItem;
  indexInDeck: number;
  totalInDeck: number;
}
