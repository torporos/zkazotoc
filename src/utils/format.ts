export function sanitizeHandle(raw: string): string {
  const normalized = raw
    .trim()
    .replace(/^@+/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/^_+/, '')
    .slice(0, 32);
  return normalized;
}

export function sanitizeAvatarUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (/^https:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

export function getInitials(name: string, fallback = '??'): string {
  const cleaned = name.trim();
  if (!cleaned) return fallback;
  // Prefer the topic part after ':' for academic subject titles like "LPZ I: Audiometrie"
  const topicPart = cleaned.includes(':') ? cleaned.split(':').slice(1).join(':').trim() : cleaned;
  const source = topicPart || cleaned;
  const rawWords = source
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/[\s-]+/)
    .filter((w) => w.length > 0);
  const meaningfulWords = rawWords.filter((w) => w.length > 1);
  const words = meaningfulWords.length >= 2 ? meaningfulWords : rawWords;
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return fallback;
}

export function getUserInitials(displayName: string, handle: string): string {
  const name = displayName.trim();
  if (name) {
    const words = name
      .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
      .split(/[\s-]+/)
      .filter(Boolean);
    if (words.length >= 2) {
      return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
    }
    if (words.length === 1) {
      return words[0].slice(0, 2).toUpperCase();
    }
  }
  return handle.slice(0, 2).toUpperCase() || '??';
}

const AVATAR_PALETTE_LIGHT = [
  { bg: '#e6dfd1', fg: '#3b3224', border: '#bfb49f' },
  { bg: '#dde5df', fg: '#253b2c', border: '#b3c4b7' },
  { bg: '#e6dce0', fg: '#4a2631', border: '#c4aeb6' },
  { bg: '#dbe2e8', fg: '#233443', border: '#aebcc9' },
  { bg: '#ebe1d3', fg: '#4d351b', border: '#cab89e' },
  { bg: '#e1dfea', fg: '#2e2948', border: '#bab6cc' },
];

const AVATAR_PALETTE_DARK = [
  { bg: '#302b24', fg: '#e5dac7', border: '#4f4638' },
  { bg: '#233027', fg: '#c8decb', border: '#3c5243' },
  { bg: '#332429', fg: '#e6cbd3', border: '#543b44' },
  { bg: '#222b33', fg: '#c8d9e8', border: '#3a4957' },
  { bg: '#332a1f', fg: '#ebd7bf', border: '#544533' },
  { bg: '#282636', fg: '#d4d0eb', border: '#44405c' },
];

export function hashString(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

export function getAvatarColors(seed: string, theme: 'light' | 'dark') {
  const palette = theme === 'dark' ? AVATAR_PALETTE_DARK : AVATAR_PALETTE_LIGHT;
  return palette[hashString(seed) % palette.length];
}

export function formatRelativeTime(ts: number): string {
  const diffSec = Math.round((Date.now() - ts) / 1000);
  if (diffSec < 45) return 'právě teď';
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `před ${diffMin} min`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `před ${diffHr} hod.`;
  const diffDays = Math.round(diffHr / 24);
  if (diffDays === 1) return 'včera';
  if (diffDays < 7) return `před ${diffDays} dny`;
  try {
    return new Intl.DateTimeFormat('cs-CZ', {
      day: 'numeric',
      month: 'numeric',
      year: 'numeric',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleDateString('cs-CZ');
  }
}

export function formatDateTime(ts: number): string {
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

export function formatCzechPlural(n: number, one: string, few: string, many: string): string {
  if (n === 1) return `1 ${one}`;
  if (n >= 2 && n <= 4) return `${n} ${few}`;
  return `${n} ${many}`;
}

export function generateShortId(prefix = ''): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return prefix ? `${prefix}-${rand}` : rand;
}

export function buildGitHubPatCreationUrl(params: {
  owner: string;
  repo: string;
  handle?: string;
  displayName?: string;
  expiresInDays?: number;
}): string {
  const cleanHandle = params.handle ? sanitizeHandle(params.handle) : '';
  const rawName = cleanHandle ? `zkazotoc-${cleanHandle}` : 'zkazotoc-pristup';
  const name = rawName.slice(0, 40);
  const descParts = ['Zkázotoč PAT'];
  if (cleanHandle) {
    descParts.push(
      params.displayName && params.displayName.trim() !== `@${cleanHandle}`
        ? `pro @${cleanHandle} (${params.displayName.trim()})`
        : `pro @${cleanHandle}`
    );
  }
  descParts.push(`– repozitář ${params.owner}/${params.repo}`);

  const query = new URLSearchParams({
    name,
    description: descParts.join(' ').slice(0, 1000),
    target_name: params.owner.trim(),
    expires_in: String(params.expiresInDays ?? 90),
    contents: 'write',
  });
  return `https://github.com/settings/personal-access-tokens/new?${query.toString()}`;
}
