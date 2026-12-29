import type { AppSettings, ThemeMode } from '../types';

const SETTINGS_KEY = 'scrolltext_settings_v1';

export const DEFAULT_GITHUB_REPO = {
  owner: 'torporos',
  repo: 'zkazotoc',
  branch: 'main',
  contentDir: 'decks',
} as const;

function getPreferredTheme(): ThemeMode {
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

export const DEFAULT_SETTINGS: AppSettings = {
  owner: DEFAULT_GITHUB_REPO.owner,
  repo: DEFAULT_GITHUB_REPO.repo,
  branch: DEFAULT_GITHUB_REPO.branch,
  contentDir: DEFAULT_GITHUB_REPO.contentDir,
  pat: '',
  theme: getPreferredTheme(),
  orderMode: 'by-subject',
  filterMode: 'all',
  autoMarkOnScroll: false,
  lastSyncedAt: null,
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS, theme: getPreferredTheme() };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const hasCustomRepo = Boolean(parsed.owner?.trim() || parsed.repo?.trim());
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      owner: hasCustomRepo ? parsed.owner?.trim() || '' : DEFAULT_GITHUB_REPO.owner,
      repo: hasCustomRepo ? parsed.repo?.trim() || '' : DEFAULT_GITHUB_REPO.repo,
      branch: parsed.branch?.trim() || DEFAULT_GITHUB_REPO.branch,
      contentDir: parsed.contentDir?.trim() || DEFAULT_GITHUB_REPO.contentDir,
    };
  } catch {
    return { ...DEFAULT_SETTINGS, theme: getPreferredTheme() };
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota / private mode errors
  }
}
