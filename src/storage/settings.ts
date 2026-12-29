import type { AppSettings, ThemeMode } from '../types';

const SETTINGS_KEY = 'scrolltext_settings_v1';

function getPreferredTheme(): ThemeMode {
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

export const DEFAULT_SETTINGS: AppSettings = {
  owner: '',
  repo: '',
  branch: 'main',
  contentDir: 'decks',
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
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      branch: parsed.branch?.trim() || 'main',
      contentDir: parsed.contentDir?.trim() || 'decks',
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
