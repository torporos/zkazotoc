import type { AppSettings, Deck, DeckItem, StoredDeck, StoredImage, SyncProgress } from '../types';
import { makeImageKey, replaceSyncedDecks } from '../storage/db';

interface GitHubContentItem {
  name: string;
  path: string;
  sha: string;
  type: 'file' | 'dir' | 'symlink' | 'submodule';
}

function buildHeaders(pat: string, accept: string): HeadersInit {
  const headers: Record<string, string> = {
    Accept: accept,
    'X-GitHub-Api-Version': '2022-11-28',
  };
  const token = pat.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function encodePathSegments(path: string): string {
  return path
    .split('/')
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

async function handleApiError(res: Response, context: string): Promise<never> {
  if (res.status === 401) {
    throw new Error(`Ověření selhalo (${context}). Zkontrolujte Personal Access Token.`);
  }
  if (res.status === 403) {
    const remaining = res.headers.get('X-RateLimit-Remaining');
    if (remaining === '0') {
      throw new Error(
        'Překročen limit GitHub API. Přidejte v Nastavení Personal Access Token nebo to zkuste později.'
      );
    }
    throw new Error(
      `Přístup odepřen (${context}). Ověřte, že váš PAT má oprávnění Read pro Contents.`
    );
  }
  if (res.status === 404) {
    throw new Error(
      `Nenalezeno: ${context}. Zkontrolujte Vlastníka, Repozitář, Větev a Složku s obsahem.`
    );
  }
  let detail = '';
  try {
    const body = (await res.json()) as { message?: string };
    if (body.message) detail = `: ${body.message}`;
  } catch {
    // ignore
  }
  throw new Error(`Chyba GitHubu ${res.status} (${context})${detail}`);
}

function validateDeck(raw: unknown, folderName: string): Deck {
  if (!raw || typeof raw !== 'object') {
    throw new Error(`Neplatný deck.json ve složce „${folderName}“: očekáván JSON objekt.`);
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || !obj.id.trim()) {
    throw new Error(`Neplatný deck.json ve složce „${folderName}“: chybí textové pole „id“.`);
  }
  if (typeof obj.title !== 'string' || !obj.title.trim()) {
    throw new Error(`Neplatný deck.json ve složce „${folderName}“: chybí textové pole „title“.`);
  }
  if (!Array.isArray(obj.items)) {
    throw new Error(`Neplatný deck.json ve složce „${folderName}“: chybí pole „items“.`);
  }

  const validItems: DeckItem[] = [];
  for (const item of obj.items) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.id !== 'string' || !rec.id.trim()) continue;

    const image =
      rec.image &&
      typeof rec.image === 'object' &&
      typeof (rec.image as Record<string, unknown>).src === 'string'
        ? {
            src: ((rec.image as Record<string, unknown>).src as string).trim(),
            alt: String((rec.image as Record<string, unknown>).alt ?? ''),
            caption:
              typeof (rec.image as Record<string, unknown>).caption === 'string'
                ? ((rec.image as Record<string, unknown>).caption as string)
                : undefined,
          }
        : undefined;

    if (rec.type === 'segment' && typeof rec.body === 'string') {
      validItems.push({
        id: rec.id,
        type: 'segment',
        heading: typeof rec.heading === 'string' ? rec.heading : undefined,
        body: rec.body,
        image,
      });
    } else if (
      rec.type === 'quiz' &&
      typeof rec.question === 'string' &&
      Array.isArray(rec.options) &&
      typeof rec.correctIndex === 'number'
    ) {
      validItems.push({
        id: rec.id,
        type: 'quiz',
        heading: typeof rec.heading === 'string' ? rec.heading : undefined,
        question: rec.question,
        image,
        options: rec.options.map((o) => String(o)),
        correctIndex: rec.correctIndex,
        explanation: typeof rec.explanation === 'string' ? rec.explanation : '',
      });
    }
  }

  return {
    id: obj.id.trim(),
    title: obj.title.trim(),
    items: validItems,
  };
}

function guessMimeType(src: string, fallback: string): string {
  const lower = src.toLowerCase();
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  return fallback || 'application/octet-stream';
}

function resolveRepoImagePath(folderPath: string, relativeSrc: string): string {
  const cleaned = relativeSrc.replace(/^\.?\//, '');
  return `${folderPath}/${cleaned}`;
}

function formatCzechSubjects(n: number): string {
  if (n === 1) return '1 předmět';
  if (n >= 2 && n <= 4) return `${n} předměty`;
  return `${n} předmětů`;
}

function formatCzechDiagrams(n: number): string {
  if (n === 1) return '1 schéma';
  if (n >= 2 && n <= 4) return `${n} schémata`;
  return `${n} schémat`;
}

export async function syncFromGitHub(
  settings: AppSettings,
  onProgress: (progress: SyncProgress) => void
): Promise<{ deckCount: number; imageCount: number; syncedAt: number }> {
  const owner = settings.owner.trim();
  const repo = settings.repo.trim();
  const branch = settings.branch.trim() || 'main';
  const contentDir = settings.contentDir.trim().replace(/^\/+|\/+$/g, '') || 'decks';
  const pat = settings.pat.trim();

  if (!owner || !repo) {
    throw new Error('Nejprve v Nastavení vyplňte Vlastníka a Repozitář na GitHubu.');
  }

  onProgress({
    status: 'syncing',
    message: `Hledám složky v ${owner}/${repo}/${contentDir}…`,
    current: 0,
    total: 0,
  });

  const dirUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
    repo
  )}/contents/${encodePathSegments(contentDir)}?ref=${encodeURIComponent(branch)}`;

  const dirRes = await fetch(dirUrl, {
    headers: buildHeaders(pat, 'application/vnd.github+json'),
  });
  if (!dirRes.ok) {
    await handleApiError(dirRes, `${owner}/${repo}/${contentDir}`);
  }

  const entries = (await dirRes.json()) as GitHubContentItem[];
  if (!Array.isArray(entries)) {
    throw new Error(`„${contentDir}“ není složka v repozitáři ${owner}/${repo}.`);
  }

  const subjectFolders = entries.filter((e) => e.type === 'dir');
  if (subjectFolders.length === 0) {
    throw new Error(`Ve složce „${contentDir}“ nebyly nalezeny žádné složky předmětů.`);
  }

  const syncedAt = Date.now();
  const fetchedDecks: Array<{ stored: StoredDeck; folderPath: string }> = [];

  for (let i = 0; i < subjectFolders.length; i++) {
    const folder = subjectFolders[i];
    onProgress({
      status: 'syncing',
      message: `Stahuji balíček ${i + 1} z ${subjectFolders.length}: ${folder.name}…`,
      current: i,
      total: subjectFolders.length,
    });

    const deckPath = `${folder.path}/deck.json`;
    const deckUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
      repo
    )}/contents/${encodePathSegments(deckPath)}?ref=${encodeURIComponent(branch)}`;

    const deckRes = await fetch(deckUrl, {
      headers: buildHeaders(pat, 'application/vnd.github.raw+json'),
    });

    if (deckRes.status === 404) {
      continue;
    }
    if (!deckRes.ok) {
      await handleApiError(deckRes, deckPath);
    }

    const rawJson: unknown = await deckRes.json();
    const deck = validateDeck(rawJson, folder.name);
    fetchedDecks.push({
      folderPath: folder.path,
      stored: {
        id: deck.id,
        slug: folder.name,
        title: deck.title,
        items: deck.items,
        enabled: true,
        isSample: false,
        syncedAt,
      },
    });
  }

  if (fetchedDecks.length === 0) {
    throw new Error(
      `Nalezeno ${subjectFolders.length} složek, ale žádná neobsahovala platný soubor deck.json.`
    );
  }

  const imageTasks: Array<{ deckId: string; folderPath: string; src: string }> = [];
  const seenKeys = new Set<string>();

  for (const { stored, folderPath } of fetchedDecks) {
    for (const item of stored.items) {
      if (item.image?.src) {
        const key = makeImageKey(stored.id, item.image.src);
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          imageTasks.push({
            deckId: stored.id,
            folderPath,
            src: item.image.src,
          });
        }
      }
    }
  }

  const storedImages: StoredImage[] = [];

  for (let i = 0; i < imageTasks.length; i++) {
    const task = imageTasks[i];
    onProgress({
      status: 'syncing',
      message: `Stahuji obrázek ${i + 1} z ${imageTasks.length}…`,
      current: i + 1,
      total: imageTasks.length,
    });

    const isAbsoluteUrl = /^https?:\/\//i.test(task.src);
    let blob: Blob | null = null;

    if (isAbsoluteUrl) {
      const res = await fetch(task.src);
      if (res.ok) {
        blob = await res.blob();
      }
    } else {
      const repoImgPath = resolveRepoImagePath(task.folderPath, task.src);
      const imgUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
        repo
      )}/contents/${encodePathSegments(repoImgPath)}?ref=${encodeURIComponent(branch)}`;

      const res = await fetch(imgUrl, {
        headers: buildHeaders(pat, 'application/vnd.github.raw+json'),
      });

      if (res.ok) {
        const rawBlob = await res.blob();
        const mime = guessMimeType(task.src, rawBlob.type);
        blob = rawBlob.type === mime ? rawBlob : new Blob([rawBlob], { type: mime });
      }
    }

    if (blob) {
      storedImages.push({
        key: makeImageKey(task.deckId, task.src),
        deckId: task.deckId,
        src: task.src,
        blob,
      });
    }
  }

  onProgress({
    status: 'syncing',
    message: 'Ukládám balíčky pro offline čtení…',
    current: imageTasks.length,
    total: imageTasks.length,
  });

  await replaceSyncedDecks(
    fetchedDecks.map((d) => d.stored),
    storedImages
  );

  onProgress({
    status: 'success',
    message: `Synchronizováno: ${formatCzechSubjects(fetchedDecks.length)} a ${formatCzechDiagrams(storedImages.length)}.`,
    current: imageTasks.length,
    total: imageTasks.length,
  });

  return {
    deckCount: fetchedDecks.length,
    imageCount: storedImages.length,
    syncedAt,
  };
}
