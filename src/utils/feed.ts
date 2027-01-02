import type {
  CombinedFeedEntry,
  FeedEntry,
  FeedScope,
  FilterMode,
  ItemProgress,
  OrderMode,
  PublicComment,
  StoredDeck,
  SubjectStats,
  UserPost,
  UserPostFeedEntry,
} from '../types';
import { makeItemKey, makePostKey } from '../storage/db';

export function buildFeedEntries(
  decks: StoredDeck[],
  orderMode: OrderMode,
  filterMode: FilterMode,
  progressMap: Record<string, ItemProgress>,
  sessionReadKeys: Set<string>
): FeedEntry[] {
  const enabledDecks = decks.filter((d) => d.enabled);

  const perDeckLists: FeedEntry[][] = enabledDecks.map((deck) => {
    const entries: FeedEntry[] = [];
    for (let i = 0; i < deck.items.length; i++) {
      const item = deck.items[i];
      const key = makeItemKey(deck.id, item.id);
      const isRead = Boolean(progressMap[key]?.read);

      if (filterMode === 'unread' && isRead && !sessionReadKeys.has(key)) {
        continue;
      }

      entries.push({
        kind: 'deck-item',
        key,
        deckId: deck.id,
        deckSlug: deck.slug,
        deckTitle: deck.title,
        item,
        indexInDeck: i + 1,
        totalInDeck: deck.items.length,
      });
    }
    return entries;
  });

  if (orderMode === 'by-subject' || perDeckLists.length <= 1) {
    return perDeckLists.flat();
  }

  const result: FeedEntry[] = [];
  const cursors = perDeckLists.map(() => 0);
  const pattern = [2, 1];
  let round = 0;
  let remaining = perDeckLists.reduce((sum, list) => sum + list.length, 0);

  while (remaining > 0) {
    const takeCount = pattern[round % pattern.length];
    let progressed = false;

    for (let d = 0; d < perDeckLists.length; d++) {
      const list = perDeckLists[d];
      for (let t = 0; t < takeCount; t++) {
        if (cursors[d] < list.length) {
          result.push(list[cursors[d]]);
          cursors[d]++;
          remaining--;
          progressed = true;
        }
      }
    }

    if (!progressed) break;
    round++;
  }

  return result;
}

export function buildCombinedFeedEntries(params: {
  decks: StoredDeck[];
  posts: UserPost[];
  unfollowedUsers: Set<string>;
  orderMode: OrderMode;
  filterMode: FilterMode;
  feedScope: FeedScope;
  progressMap: Record<string, ItemProgress>;
  sessionReadKeys: Set<string>;
}): CombinedFeedEntry[] {
  const {
    decks,
    posts,
    unfollowedUsers,
    orderMode,
    filterMode,
    feedScope,
    progressMap,
    sessionReadKeys,
  } = params;

  const deckById = new Map(decks.map((d) => [d.id, d]));

  const visiblePosts: UserPostFeedEntry[] =
    feedScope === 'decks'
      ? []
      : posts
          .filter((post) => {
            // Respect unfollowed authors (except when showing posts only? Keep consistent!)
            if (unfollowedUsers.has(post.authorHandle)) return false;
            // If post belongs to a subject that exists and is unfollowed, skip it too
            if (post.deckId) {
              const deck = deckById.get(post.deckId);
              if (deck && !deck.enabled) return false;
            }
            const key = makePostKey(post.id);
            const isRead = Boolean(progressMap[key]?.read);
            if (filterMode === 'unread' && isRead && !sessionReadKeys.has(key)) {
              return false;
            }
            return true;
          })
          .sort((a, b) => b.createdAt - a.createdAt)
          .map((post) => ({
            kind: 'user-post' as const,
            key: makePostKey(post.id),
            post,
            deckTitle: post.deckId ? deckById.get(post.deckId)?.title : undefined,
          }));

  const deckEntries: FeedEntry[] =
    feedScope === 'posts'
      ? []
      : buildFeedEntries(decks, orderMode, filterMode, progressMap, sessionReadKeys);

  // Show newest classmate posts at the top of the feed (social stream feel),
  // followed by the study items from followed subjects.
  return [...visiblePosts, ...deckEntries];
}

export function computeSubjectStats(
  deck: StoredDeck,
  progressMap: Record<string, ItemProgress>,
  commentsMap: Record<string, PublicComment[]>,
  posts: UserPost[]
): SubjectStats {
  let completedItems = 0;
  let totalSegments = 0;
  let readSegments = 0;
  let totalQuizzes = 0;
  let answeredQuizzes = 0;
  let correctQuizzes = 0;
  let firstTryCorrectQuizzes = 0;
  let totalAttempts = 0;
  let correctAttempts = 0;
  let commentCount = 0;

  for (const item of deck.items) {
    const key = makeItemKey(deck.id, item.id);
    const prog = progressMap[key];
    const itemComments = commentsMap[key];
    if (itemComments) commentCount += itemComments.length;

    if (item.type === 'segment') {
      totalSegments++;
      if (prog?.read) {
        readSegments++;
        completedItems++;
      }
    } else {
      totalQuizzes++;
      if (prog?.read) {
        completedItems++;
      }
      if (prog && prog.attempts > 0) {
        answeredQuizzes++;
        totalAttempts += prog.attempts;
        correctAttempts += prog.correctAttempts;
        if (prog.selectedOption === item.correctIndex) {
          correctQuizzes++;
        }
        if (prog.firstAttemptCorrect) {
          firstTryCorrectQuizzes++;
        }
      }
    }
  }

  let postCount = 0;
  for (const post of posts) {
    if (post.deckId === deck.id) {
      postCount++;
      const postComments = commentsMap[makePostKey(post.id)];
      if (postComments) commentCount += postComments.length;
    }
  }

  return {
    deckId: deck.id,
    totalItems: deck.items.length,
    completedItems,
    totalSegments,
    readSegments,
    totalQuizzes,
    answeredQuizzes,
    correctQuizzes,
    firstTryCorrectQuizzes,
    totalAttempts,
    correctAttempts,
    accuracyPercent:
      answeredQuizzes > 0 ? Math.round((correctQuizzes / answeredQuizzes) * 100) : null,
    firstTryPercent:
      answeredQuizzes > 0 ? Math.round((firstTryCorrectQuizzes / answeredQuizzes) * 100) : null,
    commentCount,
    postCount,
  };
}
