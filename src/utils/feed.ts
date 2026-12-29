import type {
  FeedEntry,
  FilterMode,
  ItemNote,
  ItemProgress,
  OrderMode,
  StoredDeck,
  SubjectStats,
} from '../types';
import { makeItemKey } from '../storage/db';

export function buildFeedEntries(
  decks: StoredDeck[],
  orderMode: OrderMode,
  filterMode: FilterMode,
  progressMap: Record<string, ItemProgress>,
  sessionReadKeys: Set<string>
): FeedEntry[] {
  const enabledDecks = decks.filter((d) => d.enabled);

  // Build per-deck entry lists, preserving internal sequential order
  const perDeckLists: FeedEntry[][] = enabledDecks.map((deck) => {
    const entries: FeedEntry[] = [];
    for (let i = 0; i < deck.items.length; i++) {
      const item = deck.items[i];
      const key = makeItemKey(deck.id, item.id);
      const isRead = Boolean(progressMap[key]?.read);

      // In Unread Only mode, keep items that were marked read during THIS session
      // visible & muted so scroll never jumps.
      if (filterMode === 'unread' && isRead && !sessionReadKeys.has(key)) {
        continue;
      }

      entries.push({
        key,
        deckId: deck.id,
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

  // Strict round-robin interleaving: alternates 1–2 items per enabled subject
  // while preserving each subject's internal order (gives a natural delayed-recall gap for quizzes).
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

export function computeSubjectStats(
  deck: StoredDeck,
  progressMap: Record<string, ItemProgress>,
  notesMap: Record<string, ItemNote[]>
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
  let noteCount = 0;

  for (const item of deck.items) {
    const key = makeItemKey(deck.id, item.id);
    const prog = progressMap[key];
    const itemNotes = notesMap[key];
    if (itemNotes) noteCount += itemNotes.length;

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
    noteCount,
  };
}
