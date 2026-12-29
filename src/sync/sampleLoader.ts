import type { Deck, StoredDeck } from '../types';
import { getAllDecks, makeImageKey, saveDeck, saveImage } from '../storage/db';

export async function ensureSampleDeckLoaded(): Promise<StoredDeck[]> {
  const existing = await getAllDecks();
  if (existing.length > 0) {
    return existing;
  }

  try {
    const res = await fetch('./sample-deck/deck.json');
    if (!res.ok) return [];
    const deck = (await res.json()) as Deck;

    const stored: StoredDeck = {
      id: deck.id,
      slug: 'sample-deck',
      title: deck.title,
      items: deck.items,
      enabled: true,
      isSample: true,
      syncedAt: Date.now(),
    };
    await saveDeck(stored);

    // Cache sample images as Blobs in IndexedDB so rendering path is identical to synced decks
    const seen = new Set<string>();
    for (const item of deck.items) {
      if (item.image?.src && !seen.has(item.image.src)) {
        seen.add(item.image.src);
        try {
          const cleanSrc = item.image.src.replace(/^\.?\//, '');
          const imgRes = await fetch(`./sample-deck/${cleanSrc}`);
          if (imgRes.ok) {
            const blob = await imgRes.blob();
            await saveImage({
              key: makeImageKey(deck.id, item.image.src),
              deckId: deck.id,
              src: item.image.src,
              blob,
            });
          }
        } catch {
          // Ignore individual sample image fetch failures
        }
      }
    }

    return [stored];
  } catch {
    return [];
  }
}
