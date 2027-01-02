import type {
  AppSettings,
  Deck,
  DeckItem,
  ImageSpec,
  PublicComment,
  StoredDeck,
  StoredImage,
  SyncProgress,
  UserPost,
  UserProfile,
} from '../types';
import {
  applySyncedState,
  getAllCommentsList,
  getAllDecks,
  getAllImages,
  getAllPosts,
  getAllProfiles,
  makeImageKey,
  makeItemKey,
  makePostImageScope,
  makePostKey,
  saveImage,
} from '../storage/db';
import {
  formatCzechPlural,
  generateShortId,
  sanitizeAvatarUrl,
  sanitizeHandle,
} from '../utils/format';

interface GitTreeEntry {
  path: string;
  mode: string;
  type: 'blob' | 'tree' | 'commit';
  sha: string;
  size?: number;
}

interface GitTreeResponse {
  sha: string;
  tree: GitTreeEntry[];
  truncated?: boolean;
}

interface GitHubPutResponse {
  content?: {
    path?: string;
    sha?: string;
  };
}

export interface GitHubUserInfo {
  login: string;
  name: string | null;
  bio: string | null;
  avatarUrl?: string;
}

export interface PublishCommentInput {
  itemKey: string;
  deckId: string;
  deckSlug: string;
  itemId: string;
  authorHandle: string;
  authorName: string;
  text: string;
}

export interface PublishPostInput {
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
  imageAlt?: string;
  imageCaption?: string;
}

function buildHeaders(pat: string, accept: string, hasJsonBody = false): HeadersInit {
  const headers: Record<string, string> = {
    Accept: accept,
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (hasJsonBody) {
    headers['Content-Type'] = 'application/json';
  }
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

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function handleApiError(res: Response, context: string, isWrite = false): Promise<never> {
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
      isWrite
        ? `Zápis odepřen (${context}). Ověřte, že váš PAT má oprávnění „Contents: Read and write“.`
        : `Přístup odepřen (${context}). Ověřte, že váš PAT má oprávnění Read pro Contents.`
    );
  }
  if (res.status === 404) {
    throw new Error(
      isWrite
        ? `Cíl zápisu nenalezen (${context}). Zkontrolujte repozitář, větev a oprávnění PAT.`
        : `Nenalezeno: ${context}. Zkontrolujte Vlastníka, Repozitář, Větev a Složku s obsahem.`
    );
  }
  if (res.status === 409) {
    throw new Error(
      `Konflikt verzí na GitHubu (${context}). Spusťte Synchronizaci a zkuste akci znovu.`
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

function normalizeRepoConfig(settings: AppSettings) {
  const owner = settings.owner.trim();
  const repo = settings.repo.trim();
  const branch = settings.branch.trim() || 'main';
  const contentDir = settings.contentDir.trim().replace(/^\/+|\/+$/g, '') || 'decks';
  const pat = settings.pat.trim();
  return { owner, repo, branch, contentDir, pat };
}

function requireWriteAccess(settings: AppSettings) {
  const cfg = normalizeRepoConfig(settings);
  if (!cfg.owner || !cfg.repo) {
    throw new Error('Nejprve v Nastavení vyplňte Vlastníka a Repozitář na GitHubu.');
  }
  if (!cfg.pat) {
    throw new Error(
      'Pro publikování je potřeba v Nastavení vyplnit GitHub PAT s oprávněním „Contents: Read and write“.'
    );
  }
  return cfg;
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

    const image = parseImageSpec(rec.image);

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

function parseImageSpec(raw: unknown): ImageSpec | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const rec = raw as Record<string, unknown>;
  if (typeof rec.src !== 'string' || !rec.src.trim()) return undefined;
  return {
    src: rec.src.trim(),
    alt: String(rec.alt ?? ''),
    caption: typeof rec.caption === 'string' ? rec.caption : undefined,
  };
}

function parseUserProfile(raw: unknown, handleFromPath: string, path: string, sha: string): UserProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const handle = sanitizeHandle(typeof rec.handle === 'string' ? rec.handle : handleFromPath);
  if (!handle) return null;
  const displayName =
    typeof rec.displayName === 'string' && rec.displayName.trim()
      ? rec.displayName.trim()
      : `@${handle}`;
  return {
    handle,
    displayName,
    bio: typeof rec.bio === 'string' ? rec.bio.trim() : '',
    avatarUrl: sanitizeAvatarUrl(typeof rec.avatarUrl === 'string' ? rec.avatarUrl : undefined),
    githubLogin: typeof rec.githubLogin === 'string' ? rec.githubLogin.trim() : undefined,
    updatedAt: typeof rec.updatedAt === 'number' ? rec.updatedAt : Date.now(),
    path,
    sha,
  };
}

function parseUserPost(
  raw: unknown,
  meta: { path: string; sha: string; deckSlug?: string; deckId?: string; folderAuthor?: string }
): UserPost | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : '';
  if (!id) return null;
  const type = rec.type === 'quiz' ? 'quiz' : 'segment';
  const authorHandle = sanitizeHandle(
    typeof rec.authorHandle === 'string' ? rec.authorHandle : meta.folderAuthor ?? ''
  );
  if (!authorHandle) return null;

  const image = parseImageSpec(rec.image);
  const base: UserPost = {
    id,
    type,
    deckId: meta.deckId ?? (typeof rec.deckId === 'string' ? rec.deckId : undefined),
    deckSlug: meta.deckSlug ?? (typeof rec.deckSlug === 'string' ? rec.deckSlug : undefined),
    authorHandle,
    authorName:
      typeof rec.authorName === 'string' && rec.authorName.trim()
        ? rec.authorName.trim()
        : `@${authorHandle}`,
    heading: typeof rec.heading === 'string' && rec.heading.trim() ? rec.heading.trim() : undefined,
    image,
    createdAt: typeof rec.createdAt === 'number' ? rec.createdAt : Date.now(),
    path: meta.path,
    sha: meta.sha,
  };

  if (type === 'quiz') {
    if (
      typeof rec.question !== 'string' ||
      !Array.isArray(rec.options) ||
      rec.options.length < 2 ||
      typeof rec.correctIndex !== 'number'
    ) {
      return null;
    }
    return {
      ...base,
      question: rec.question,
      options: rec.options.map((o) => String(o)),
      correctIndex: Math.max(0, Math.min(rec.options.length - 1, Math.trunc(rec.correctIndex))),
      explanation: typeof rec.explanation === 'string' ? rec.explanation : '',
    };
  }

  if (typeof rec.body !== 'string' || !rec.body.trim()) {
    return null;
  }

  return {
    ...base,
    body: rec.body,
  };
}

function parsePublicComment(
  raw: unknown,
  meta: {
    path: string;
    sha: string;
    deckSlug: string;
    deckId: string;
    itemId: string;
    isUserPost: boolean;
  }
): PublicComment | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : '';
  const text = typeof rec.text === 'string' ? rec.text.trim() : '';
  if (!id || !text) return null;
  const authorHandle = sanitizeHandle(typeof rec.authorHandle === 'string' ? rec.authorHandle : '');
  if (!authorHandle) return null;

  const itemId =
    typeof rec.itemId === 'string' && rec.itemId.trim() ? rec.itemId.trim() : meta.itemId;
  const itemKey =
    typeof rec.itemKey === 'string' && rec.itemKey.trim()
      ? rec.itemKey.trim()
      : meta.isUserPost
        ? makePostKey(itemId)
        : makeItemKey(meta.deckId, itemId);

  return {
    id,
    itemKey,
    deckId: typeof rec.deckId === 'string' && rec.deckId.trim() ? rec.deckId.trim() : meta.deckId,
    deckSlug:
      typeof rec.deckSlug === 'string' && rec.deckSlug.trim() ? rec.deckSlug.trim() : meta.deckSlug,
    itemId,
    authorHandle,
    authorName:
      typeof rec.authorName === 'string' && rec.authorName.trim()
        ? rec.authorName.trim()
        : `@${authorHandle}`,
    text,
    createdAt: typeof rec.createdAt === 'number' ? rec.createdAt : Date.now(),
    path: meta.path,
    sha: meta.sha,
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

function guessFileExtension(file: File): string {
  const nameLower = file.name.toLowerCase();
  if (nameLower.endsWith('.png') || file.type === 'image/png') return 'png';
  if (nameLower.endsWith('.jpg') || nameLower.endsWith('.jpeg') || file.type === 'image/jpeg') {
    return 'jpg';
  }
  if (nameLower.endsWith('.webp') || file.type === 'image/webp') return 'webp';
  if (nameLower.endsWith('.gif') || file.type === 'image/gif') return 'gif';
  if (nameLower.endsWith('.svg') || file.type === 'image/svg+xml') return 'svg';
  return 'png';
}

function resolveRepoImagePath(folderPath: string, relativeSrc: string): string {
  const cleaned = relativeSrc.replace(/^\.?\//, '');
  return `${folderPath}/${cleaned}`;
}

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<void>
): Promise<void> {
  let cursor = 0;
  const count = Math.min(limit, items.length);
  const runners = Array.from({ length: count }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
}

async function fetchRawFile(
  owner: string,
  repo: string,
  branch: string,
  pat: string,
  path: string
): Promise<Response> {
  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
    repo
  )}/contents/${encodePathSegments(path)}?ref=${encodeURIComponent(branch)}`;
  return fetch(url, {
    headers: buildHeaders(pat, 'application/vnd.github.raw+json'),
  });
}

async function getExistingFileSha(
  owner: string,
  repo: string,
  branch: string,
  pat: string,
  path: string
): Promise<string | undefined> {
  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
    repo
  )}/contents/${encodePathSegments(path)}?ref=${encodeURIComponent(branch)}`;
  const res = await fetch(url, {
    headers: buildHeaders(pat, 'application/vnd.github+json'),
  });
  if (res.status === 404) return undefined;
  if (!res.ok) {
    await handleApiError(res, path, false);
  }
  const data = (await res.json()) as { sha?: string };
  return typeof data.sha === 'string' ? data.sha : undefined;
}

async function putRepoFile(
  settings: AppSettings,
  path: string,
  base64Content: string,
  message: string,
  sha?: string
): Promise<{ path: string; sha?: string }> {
  const { owner, repo, branch, pat } = requireWriteAccess(settings);
  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
    repo
  )}/contents/${encodePathSegments(path)}`;

  const payload: Record<string, string> = {
    message,
    content: base64Content,
    branch,
  };
  if (sha) payload.sha = sha;

  const res = await fetch(url, {
    method: 'PUT',
    headers: buildHeaders(pat, 'application/vnd.github+json', true),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    await handleApiError(res, path, true);
  }
  const data = (await res.json()) as GitHubPutResponse;
  return {
    path: data.content?.path || path,
    sha: data.content?.sha,
  };
}

async function deleteRepoFile(
  settings: AppSettings,
  path: string,
  knownSha: string | undefined,
  message: string
): Promise<void> {
  const { owner, repo, branch, pat } = requireWriteAccess(settings);
  const sha = knownSha || (await getExistingFileSha(owner, repo, branch, pat, path));
  if (!sha) return;

  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
    repo
  )}/contents/${encodePathSegments(path)}`;

  const res = await fetch(url, {
    method: 'DELETE',
    headers: buildHeaders(pat, 'application/vnd.github+json', true),
    body: JSON.stringify({
      message,
      sha,
      branch,
    }),
  });
  if (res.status === 404) return;
  if (!res.ok) {
    await handleApiError(res, path, true);
  }
}

export async function fetchGitHubUser(pat: string): Promise<GitHubUserInfo> {
  const token = pat.trim();
  if (!token) {
    throw new Error('Nejprve zadejte GitHub Personal Access Token.');
  }
  const res = await fetch('https://api.github.com/user', {
    headers: buildHeaders(token, 'application/vnd.github+json'),
  });
  if (!res.ok) {
    await handleApiError(res, 'GitHub účet (/user)', false);
  }
  const data = (await res.json()) as {
    login?: string;
    name?: string | null;
    bio?: string | null;
    avatar_url?: string;
  };
  if (!data.login) {
    throw new Error('GitHub nevrátil přihlašovací jméno účtu.');
  }
  return {
    login: data.login,
    name: data.name ?? null,
    bio: data.bio ?? null,
    avatarUrl: sanitizeAvatarUrl(data.avatar_url),
  };
}

export async function saveUserProfileToGitHub(
  settings: AppSettings,
  profile: Omit<UserProfile, 'path' | 'sha' | 'updatedAt'>
): Promise<UserProfile> {
  const { owner, repo, branch, contentDir, pat } = requireWriteAccess(settings);
  const handle = sanitizeHandle(profile.handle);
  if (!handle) {
    throw new Error('Uživatelský @handle musí obsahovat alespoň jedno písmeno nebo číslo.');
  }
  const path = `${contentDir}/_users/${handle}/profile.json`;
  const existingSha = await getExistingFileSha(owner, repo, branch, pat, path);
  const now = Date.now();
  const payload: Omit<UserProfile, 'path' | 'sha'> = {
    handle,
    displayName: profile.displayName.trim() || `@${handle}`,
    bio: profile.bio.trim(),
    avatarUrl: sanitizeAvatarUrl(profile.avatarUrl),
    githubLogin: profile.githubLogin?.trim() || undefined,
    updatedAt: now,
  };
  const saved = await putRepoFile(
    settings,
    path,
    utf8ToBase64(JSON.stringify(payload, null, 2)),
    `profil: aktualizace @${handle}`,
    existingSha
  );
  return {
    ...payload,
    path: saved.path,
    sha: saved.sha,
  };
}

export async function publishCommentToGitHub(
  settings: AppSettings,
  input: PublishCommentInput
): Promise<PublicComment> {
  const { contentDir } = requireWriteAccess(settings);
  const authorHandle = sanitizeHandle(input.authorHandle);
  if (!authorHandle) {
    throw new Error('Nejprve si v Mém profilu nastavte svůj @handle.');
  }
  const text = input.text.trim();
  if (!text) {
    throw new Error('Komentář nesmí být prázdný.');
  }

  const now = Date.now();
  const id = generateShortId('c');
  const filename = `${now}-${id}.json`;
  const path = `${contentDir}/${input.deckSlug}/comments/${input.itemId}/${filename}`;

  const payload: Omit<PublicComment, 'path' | 'sha'> = {
    id,
    itemKey: input.itemKey,
    deckId: input.deckId,
    deckSlug: input.deckSlug,
    itemId: input.itemId,
    authorHandle,
    authorName: input.authorName.trim() || `@${authorHandle}`,
    text,
    createdAt: now,
  };

  const saved = await putRepoFile(
    settings,
    path,
    utf8ToBase64(JSON.stringify(payload, null, 2)),
    `komentář: @${authorHandle} → ${input.deckSlug}/${input.itemId}`
  );

  return {
    ...payload,
    path: saved.path,
    sha: saved.sha,
  };
}

export async function deleteCommentFromGitHub(
  settings: AppSettings,
  comment: PublicComment
): Promise<void> {
  if (!comment.path) return;
  await deleteRepoFile(
    settings,
    comment.path,
    comment.sha,
    `komentář: smazán @${comment.authorHandle}`
  );
}

export async function publishUserPostToGitHub(
  settings: AppSettings,
  input: PublishPostInput,
  imageFile?: File | null
): Promise<UserPost> {
  const { contentDir } = requireWriteAccess(settings);
  const authorHandle = sanitizeHandle(input.authorHandle);
  if (!authorHandle) {
    throw new Error('Nejprve si v Mém profilu nastavte svůj @handle.');
  }

  const now = Date.now();
  const id = generateShortId('p');
  const postsBaseDir = input.deckSlug
    ? `${contentDir}/${input.deckSlug}/posts`
    : `${contentDir}/_users/${authorHandle}/posts`;

  let imageSpec: ImageSpec | undefined;
  let uploadedImageBlob: Blob | null = null;
  let uploadedImagePath: string | undefined;
  let uploadedImageSha: string | undefined;

  if (imageFile) {
    if (imageFile.size > 5 * 1024 * 1024) {
      throw new Error('Obrázek je příliš velký (maximum je 5 MB).');
    }
    const ext = guessFileExtension(imageFile);
    const imgFilename = `${now}-${id}.${ext}`;
    const imgRepoPath = `${postsBaseDir}/images/${imgFilename}`;
    const imgBase64 = await blobToBase64(imageFile);
    const savedImg = await putRepoFile(
      settings,
      imgRepoPath,
      imgBase64,
      `příspěvek obrázek: @${authorHandle} (${imgFilename})`
    );
    uploadedImagePath = savedImg.path;
    uploadedImageSha = savedImg.sha;
    uploadedImageBlob = imageFile;
    imageSpec = {
      src: `posts/images/${imgFilename}`,
      alt: input.imageAlt?.trim() || input.heading?.trim() || `Obrázek od @${authorHandle}`,
      caption: input.imageCaption?.trim() || undefined,
    };
  }

  const payload: Omit<UserPost, 'path' | 'sha'> = {
    id,
    type: input.type,
    deckId: input.deckId || undefined,
    deckSlug: input.deckSlug || undefined,
    authorHandle,
    authorName: input.authorName.trim() || `@${authorHandle}`,
    heading: input.heading?.trim() || undefined,
    body: input.type === 'segment' ? input.body?.trim() || '' : undefined,
    question: input.type === 'quiz' ? input.question?.trim() || '' : undefined,
    options: input.type === 'quiz' ? input.options?.map((o) => o.trim()).filter(Boolean) : undefined,
    correctIndex: input.type === 'quiz' ? input.correctIndex ?? 0 : undefined,
    explanation: input.type === 'quiz' ? input.explanation?.trim() || '' : undefined,
    image: imageSpec,
    createdAt: now,
  };

  const postPath = `${postsBaseDir}/${now}-${id}.json`;
  const savedPost = await putRepoFile(
    settings,
    postPath,
    utf8ToBase64(JSON.stringify(payload, null, 2)),
    `příspěvek: @${authorHandle}${input.deckSlug ? ` (${input.deckSlug})` : ''}`
  );

  const created: UserPost = {
    ...payload,
    path: savedPost.path,
    sha: savedPost.sha,
  };

  if (uploadedImageBlob && imageSpec) {
    const scope = makePostImageScope(created);
    await saveImage({
      key: makeImageKey(scope, imageSpec.src),
      deckId: scope,
      src: imageSpec.src,
      blob: uploadedImageBlob,
      sha: uploadedImageSha,
      repoPath: uploadedImagePath,
    });
  }

  return created;
}

export async function deleteUserPostFromGitHub(
  settings: AppSettings,
  post: UserPost
): Promise<void> {
  if (!post.path) return;
  await deleteRepoFile(settings, post.path, post.sha, `příspěvek: smazán @${post.authorHandle}`);

  if (post.image?.src && post.image.src.startsWith('posts/images/')) {
    const { contentDir } = normalizeRepoConfig(settings);
    const imgPath = post.deckSlug
      ? `${contentDir}/${post.deckSlug}/${post.image.src}`
      : `${contentDir}/_users/${post.authorHandle}/${post.image.src}`;
    try {
      await deleteRepoFile(settings, imgPath, undefined, `příspěvek obrázek: smazán ${post.id}`);
    } catch {
      // Ignore cleanup error for image
    }
  }
}

export async function syncFromGitHub(
  settings: AppSettings,
  onProgress: (progress: SyncProgress) => void
): Promise<{
  deckCount: number;
  imageCount: number;
  postCount: number;
  commentCount: number;
  profileCount: number;
  syncedAt: number;
}> {
  const { owner, repo, branch, contentDir, pat } = normalizeRepoConfig(settings);

  if (!owner || !repo) {
    throw new Error('Nejprve v Nastavení vyplňte Vlastníka a Repozitář na GitHubu.');
  }

  onProgress({
    status: 'syncing',
    message: `Načítám strom souborů z ${owner}/${repo}/${contentDir}…`,
    current: 0,
    total: 0,
  });

  // Single Git Trees API call discovers all decks, diagrams, profiles, posts, and comments!
  const treeUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
    repo
  )}/git/trees/${encodeURIComponent(branch)}?recursive=1`;

  const treeRes = await fetch(treeUrl, {
    headers: buildHeaders(pat, 'application/vnd.github+json'),
  });
  if (!treeRes.ok) {
    await handleApiError(treeRes, `${owner}/${repo}@${branch}`, false);
  }

  const treeData = (await treeRes.json()) as GitTreeResponse;
  const prefix = `${contentDir}/`;
  const blobs = treeData.tree.filter((e) => e.type === 'blob' && e.path.startsWith(prefix));

  const blobByPath = new Map<string, GitTreeEntry>();
  const deckFiles: Array<{ slug: string; entry: GitTreeEntry }> = [];
  const profileFiles: Array<{ handle: string; entry: GitTreeEntry }> = [];
  const subjectPostFiles: Array<{ slug: string; entry: GitTreeEntry }> = [];
  const userPostFiles: Array<{ handle: string; entry: GitTreeEntry }> = [];
  const commentFiles: Array<{
    deckSlug: string;
    itemId: string;
    isUserFolder: boolean;
    entry: GitTreeEntry;
  }> = [];

  for (const entry of blobs) {
    blobByPath.set(entry.path, entry);
    const rel = entry.path.slice(prefix.length);
    const parts = rel.split('/');

    // decks/_users/<handle>/...
    if (parts[0] === '_users' && parts.length >= 3) {
      const handle = parts[1];
      if (parts.length === 3 && parts[2] === 'profile.json') {
        profileFiles.push({ handle, entry });
      } else if (parts.length === 4 && parts[2] === 'posts' && parts[3].endsWith('.json')) {
        userPostFiles.push({ handle, entry });
      } else if (parts.length === 5 && parts[2] === 'comments' && parts[4].endsWith('.json')) {
        commentFiles.push({
          deckSlug: `_users/${handle}`,
          itemId: parts[3],
          isUserFolder: true,
          entry,
        });
      }
      continue;
    }

    // Ignore other underscore-prefixed internal directories
    if (parts[0].startsWith('_')) continue;

    const slug = parts[0];
    if (parts.length === 2 && parts[1] === 'deck.json') {
      deckFiles.push({ slug, entry });
    } else if (parts.length === 3 && parts[1] === 'posts' && parts[2].endsWith('.json')) {
      subjectPostFiles.push({ slug, entry });
    } else if (parts.length === 4 && parts[1] === 'comments' && parts[3].endsWith('.json')) {
      commentFiles.push({
        deckSlug: slug,
        itemId: parts[2],
        isUserFolder: false,
        entry,
      });
    }
  }

  if (deckFiles.length === 0) {
    throw new Error(`Ve složce „${contentDir}“ nebyly nalezeny žádné soubory deck.json.`);
  }

  // Load existing local cache so unchanged SHA entries cost 0 HTTP requests
  const [cachedDecks, cachedImages, cachedProfiles, cachedPosts, cachedComments] =
    await Promise.all([
      getAllDecks(),
      getAllImages(),
      getAllProfiles(),
      getAllPosts(),
      getAllCommentsList(),
    ]);

  const cachedDeckBySlug = new Map(cachedDecks.filter((d) => !d.isSample).map((d) => [d.slug, d]));
  const cachedImageByKey = new Map(cachedImages.map((img) => [img.key, img]));
  const cachedProfileByPath = new Map(
    cachedProfiles.filter((p) => p.path).map((p) => [p.path!, p])
  );
  const cachedPostByPath = new Map(cachedPosts.filter((p) => p.path).map((p) => [p.path!, p]));
  const cachedCommentByPath = new Map(
    cachedComments.filter((c) => c.path).map((c) => [c.path!, c])
  );

  const syncedAt = Date.now();
  const fetchedDecks: Array<{ stored: StoredDeck; folderPath: string }> = [];
  const fetchedProfiles: UserProfile[] = [];
  const fetchedPosts: UserPost[] = [];
  const fetchedComments: PublicComment[] = [];

  const totalMetaCount =
    deckFiles.length +
    profileFiles.length +
    subjectPostFiles.length +
    userPostFiles.length +
    commentFiles.length;
  let completedMeta = 0;

  const bumpMeta = (label: string) => {
    completedMeta++;
    onProgress({
      status: 'syncing',
      message: label,
      current: completedMeta,
      total: totalMetaCount,
    });
  };

  // 1. Sync Decks (SHA-cached)
  await runWithConcurrency(deckFiles, 5, async ({ slug, entry }) => {
    const cached = cachedDeckBySlug.get(slug);
    if (cached && cached.sha === entry.sha) {
      fetchedDecks.push({
        folderPath: `${contentDir}/${slug}`,
        stored: { ...cached, syncedAt },
      });
      bumpMeta(`Balíček beze změn: ${slug}`);
      return;
    }

    const res = await fetchRawFile(owner, repo, branch, pat, entry.path);
    if (res.status === 404) {
      bumpMeta(`Přeskočeno: ${slug}`);
      return;
    }
    if (!res.ok) {
      await handleApiError(res, entry.path, false);
    }
    const rawJson: unknown = await res.json();
    const deck = validateDeck(rawJson, slug);
    fetchedDecks.push({
      folderPath: `${contentDir}/${slug}`,
      stored: {
        id: deck.id,
        slug,
        title: deck.title,
        items: deck.items,
        enabled: cached ? cached.enabled : true,
        isSample: false,
        syncedAt,
        sha: entry.sha,
      },
    });
    bumpMeta(`Aktualizuji balíček: ${slug}…`);
  });

  if (fetchedDecks.length === 0) {
    throw new Error('Nepodařilo se načíst žádný platný soubor deck.json.');
  }

  const slugToDeckId = new Map(fetchedDecks.map((d) => [d.stored.slug, d.stored.id]));

  // 2. Sync Profiles (SHA-cached)
  await runWithConcurrency(profileFiles, 5, async ({ handle, entry }) => {
    const cached = cachedProfileByPath.get(entry.path);
    if (cached && cached.sha === entry.sha) {
      fetchedProfiles.push(cached);
      bumpMeta(`Profil beze změn: @${handle}`);
      return;
    }
    const res = await fetchRawFile(owner, repo, branch, pat, entry.path);
    if (res.ok) {
      try {
        const parsed = parseUserProfile(await res.json(), handle, entry.path, entry.sha);
        if (parsed) fetchedProfiles.push(parsed);
      } catch {
        // skip invalid profile json
      }
    }
    bumpMeta(`Stahuji profil @${handle}…`);
  });

  // 3. Sync Posts (SHA-cached)
  const allPostTasks = [
    ...subjectPostFiles.map((t) => ({
      entry: t.entry,
      deckSlug: t.slug,
      deckId: slugToDeckId.get(t.slug) ?? t.slug,
      folderAuthor: undefined as string | undefined,
    })),
    ...userPostFiles.map((t) => ({
      entry: t.entry,
      deckSlug: undefined as string | undefined,
      deckId: undefined as string | undefined,
      folderAuthor: t.handle,
    })),
  ];

  await runWithConcurrency(allPostTasks, 5, async (task) => {
    const cached = cachedPostByPath.get(task.entry.path);
    if (cached && cached.sha === task.entry.sha) {
      fetchedPosts.push(cached);
      bumpMeta('Příspěvek beze změn');
      return;
    }
    const res = await fetchRawFile(owner, repo, branch, pat, task.entry.path);
    if (res.ok) {
      try {
        const parsed = parseUserPost(await res.json(), {
          path: task.entry.path,
          sha: task.entry.sha,
          deckSlug: task.deckSlug,
          deckId: task.deckId,
          folderAuthor: task.folderAuthor,
        });
        if (parsed) fetchedPosts.push(parsed);
      } catch {
        // skip invalid post json
      }
    }
    bumpMeta('Stahuji příspěvky spolužáků…');
  });

  const knownPostIds = new Set(fetchedPosts.map((p) => p.id));

  // 4. Sync Comments (SHA-cached)
  await runWithConcurrency(commentFiles, 6, async (task) => {
    const cached = cachedCommentByPath.get(task.entry.path);
    if (cached && cached.sha === task.entry.sha) {
      fetchedComments.push(cached);
      bumpMeta('Komentář beze změn');
      return;
    }
    const res = await fetchRawFile(owner, repo, branch, pat, task.entry.path);
    if (res.ok) {
      try {
        const isUserPost = task.isUserFolder || knownPostIds.has(task.itemId);
        const resolvedDeckId = task.isUserFolder
          ? `_user:${task.deckSlug.replace(/^_users\//, '')}`
          : slugToDeckId.get(task.deckSlug) ?? task.deckSlug;
        const parsed = parsePublicComment(await res.json(), {
          path: task.entry.path,
          sha: task.entry.sha,
          deckSlug: task.deckSlug,
          deckId: resolvedDeckId,
          itemId: task.itemId,
          isUserPost,
        });
        if (parsed) fetchedComments.push(parsed);
      } catch {
        // skip invalid comment json
      }
    }
    bumpMeta('Stahuji komentáře…');
  });

  // 5. Collect and SHA-cache all Images (both deck diagrams & user post images)
  const imageTasks: Array<{
    deckId: string;
    folderPath: string;
    src: string;
    repoPath?: string;
    sha?: string;
  }> = [];
  const keepImageKeys = new Set<string>();
  const queuedKeys = new Set<string>();

  const queueImage = (deckId: string, folderPath: string, src: string) => {
    const key = makeImageKey(deckId, src);
    keepImageKeys.add(key);
    if (queuedKeys.has(key)) return;
    queuedKeys.add(key);

    const isAbsoluteUrl = /^https?:\/\//i.test(src);
    if (isAbsoluteUrl) {
      if (!cachedImageByKey.has(key)) {
        imageTasks.push({ deckId, folderPath, src });
      }
      return;
    }

    const repoPath = resolveRepoImagePath(folderPath, src);
    const treeEntry = blobByPath.get(repoPath);
    const cached = cachedImageByKey.get(key);
    if (cached && treeEntry && cached.sha === treeEntry.sha) {
      return; // Already cached with exact matching SHA!
    }
    if (treeEntry) {
      imageTasks.push({ deckId, folderPath, src, repoPath, sha: treeEntry.sha });
    } else if (!cached) {
      // Fallback attempt even if not matched cleanly in map
      imageTasks.push({ deckId, folderPath, src, repoPath });
    }
  };

  for (const { stored, folderPath } of fetchedDecks) {
    for (const item of stored.items) {
      if (item.image?.src) {
        queueImage(stored.id, folderPath, item.image.src);
      }
    }
  }

  for (const post of fetchedPosts) {
    if (post.image?.src) {
      const scope = makePostImageScope(post);
      const folderPath = post.deckSlug
        ? `${contentDir}/${post.deckSlug}`
        : `${contentDir}/_users/${post.authorHandle}`;
      queueImage(scope, folderPath, post.image.src);
    }
  }

  const fetchedImages: StoredImage[] = [];
  let imgDone = 0;

  await runWithConcurrency(imageTasks, 5, async (task) => {
    imgDone++;
    onProgress({
      status: 'syncing',
      message: `Stahuji obrázek ${imgDone} z ${imageTasks.length}…`,
      current: imgDone,
      total: imageTasks.length,
    });

    const isAbsoluteUrl = /^https?:\/\//i.test(task.src);
    let blob: Blob | null = null;

    if (isAbsoluteUrl) {
      try {
        const res = await fetch(task.src);
        if (res.ok) blob = await res.blob();
      } catch {
        blob = null;
      }
    } else if (task.repoPath) {
      const res = await fetchRawFile(owner, repo, branch, pat, task.repoPath);
      if (res.ok) {
        const rawBlob = await res.blob();
        const mime = guessMimeType(task.src, rawBlob.type);
        blob = rawBlob.type === mime ? rawBlob : new Blob([rawBlob], { type: mime });
      }
    }

    if (blob) {
      fetchedImages.push({
        key: makeImageKey(task.deckId, task.src),
        deckId: task.deckId,
        src: task.src,
        blob,
        sha: task.sha,
        repoPath: task.repoPath,
      });
    }
  });

  onProgress({
    status: 'syncing',
    message: 'Ukládám obsah pro offline čtení…',
    current: imageTasks.length,
    total: imageTasks.length,
  });

  await applySyncedState({
    decks: fetchedDecks.map((d) => d.stored),
    images: fetchedImages,
    keepImageKeys,
    comments: fetchedComments,
    posts: fetchedPosts,
    profiles: fetchedProfiles,
  });

  const summaryParts = [
    formatCzechPlural(fetchedDecks.length, 'předmět', 'předměty', 'předmětů'),
    formatCzechPlural(keepImageKeys.size, 'obrázek', 'obrázky', 'obrázků'),
  ];
  if (fetchedPosts.length > 0) {
    summaryParts.push(formatCzechPlural(fetchedPosts.length, 'příspěvek', 'příspěvky', 'příspěvků'));
  }
  if (fetchedComments.length > 0) {
    summaryParts.push(
      formatCzechPlural(fetchedComments.length, 'komentář', 'komentáře', 'komentářů')
    );
  }
  if (fetchedProfiles.length > 0) {
    summaryParts.push(formatCzechPlural(fetchedProfiles.length, 'profil', 'profily', 'profilů'));
  }

  onProgress({
    status: 'success',
    message: `Synchronizováno: ${summaryParts.join(', ')}.`,
    current: imageTasks.length,
    total: imageTasks.length,
  });

  return {
    deckCount: fetchedDecks.length,
    imageCount: keepImageKeys.size,
    postCount: fetchedPosts.length,
    commentCount: fetchedComments.length,
    profileCount: fetchedProfiles.length,
    syncedAt,
  };
}
