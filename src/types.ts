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
  sha?: string;
}

export interface StoredImage {
  key: string; // `${deckId}::${src}`
  deckId: string;
  src: string;
  blob: Blob;
  sha?: string;
  repoPath?: string;
}

export interface ItemProgress {
  key: string; // `${deckId}::${itemId}` or `post::${postId}`
  deckId: string;
  itemId: string;
  read: boolean;
  selectedOption?: number;
  firstAttemptCorrect?: boolean;
  attempts: number;
  correctAttempts: number;
  updatedAt: number;
}

/** Legacy private note type retained solely for IndexedDB v1 schema compatibility. */
export interface ItemNote {
  id: string;
  itemKey: string;
  deckId: string;
  itemId: string;
  text: string;
  createdAt: number;
  updatedAt: number;
}

export interface UserProfile {
  handle: string; // lowercase ASCII slug without '@'
  displayName: string;
  bio: string;
  avatarUrl?: string;
  githubLogin?: string;
  updatedAt: number;
  path?: string;
  sha?: string;
}

export interface LocalProfileSettings {
  handle: string;
  displayName: string;
  bio: string;
  avatarUrl?: string;
  githubLogin?: string;
}

export interface UserPost {
  id: string;
  type: 'segment' | 'quiz';
  deckId?: string;
  deckSlug?: string;
  authorHandle: string;
  authorName: string;
  heading?: string;
  body?: string;
  question?: string;
  options?: string[];
  correctIndex?: number;
  explanation?: string;
  image?: ImageSpec;
  createdAt: number;
  path?: string;
  sha?: string;
}

export interface PublicComment {
  id: string;
  itemKey: string; // `${deckId}::${itemId}` or `post::${postId}`
  deckId: string; // deck.id or `_user:${authorHandle}` for personal posts
  deckSlug: string; // subject slug or `_users/${authorHandle}` for personal posts
  itemId: string; // deck item id or user post id
  authorHandle: string;
  authorName: string;
  text: string;
  createdAt: number;
  path?: string;
  sha?: string;
}

export type ThemeMode = 'light' | 'dark';
export type OrderMode = 'by-subject' | 'interleaved';
export type FilterMode = 'all' | 'unread';
export type FeedScope = 'all' | 'posts' | 'decks';

export type ActiveView =
  | { kind: 'feed' }
  | { kind: 'profiles'; tab?: 'subjects' | 'users' }
  | { kind: 'subject-profile'; deckId: string }
  | { kind: 'user-profile'; handle: string };

export interface AppSettings {
  owner: string;
  repo: string;
  branch: string;
  contentDir: string;
  pat: string;
  theme: ThemeMode;
  orderMode: OrderMode;
  filterMode: FilterMode;
  feedScope: FeedScope;
  autoMarkOnScroll: boolean;
  lastSyncedAt: number | null;
  profile: LocalProfileSettings;
  unfollowedUsers: string[];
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
  commentCount: number;
  postCount: number;
}

export interface FeedEntry {
  kind: 'deck-item';
  key: string; // `${deckId}::${itemId}`
  deckId: string;
  deckSlug: string;
  deckTitle: string;
  item: DeckItem;
  indexInDeck: number;
  totalInDeck: number;
}

export interface UserPostFeedEntry {
  kind: 'user-post';
  key: string; // `post::${post.id}`
  post: UserPost;
  deckTitle?: string;
}

export type CombinedFeedEntry = FeedEntry | UserPostFeedEntry;
