import { defaultStorage, type StorageLike } from './storage';

export const THEME_STORAGE_KEY = 'iopexTaskTracker.theme';

export const THEME_PREFERENCES = ['light', 'dark', 'system'] as const;

export type ThemePreference = (typeof THEME_PREFERENCES)[number];

export type ResolvedTheme = 'light' | 'dark';

type ThemeRoot = {
  setAttribute: (name: string, value: string) => void;
};

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system';
}

export function readThemePreference(storage?: StorageLike | null): ThemePreference {
  const store = storage === undefined ? defaultStorage() : storage;
  if (!store || typeof store.getItem !== 'function') {
    return 'system';
  }
  try {
    const stored = store.getItem(THEME_STORAGE_KEY);
    return isThemePreference(stored) ? stored : 'system';
  } catch {
    return 'system';
  }
}

export function writeThemePreference(preference: ThemePreference, storage?: StorageLike | null): boolean {
  if (!isThemePreference(preference)) {
    return false;
  }
  const store = storage === undefined ? defaultStorage() : storage;
  if (!store || typeof store.setItem !== 'function') {
    return false;
  }
  try {
    store.setItem(THEME_STORAGE_KEY, preference);
    return true;
  } catch {
    return false;
  }
}

export function resolveTheme(preference: ThemePreference, prefersDark: boolean): ResolvedTheme {
  if (preference === 'system') {
    return prefersDark ? 'dark' : 'light';
  }
  return preference;
}

export function applyTheme(preference: ThemePreference, root?: ThemeRoot | null): void {
  if (!isThemePreference(preference)) {
    return;
  }
  const target = root === undefined ? currentRoot() : root;
  if (!target) {
    return;
  }
  target.setAttribute('data-theme', preference);
}

function currentRoot(): ThemeRoot | null {
  if (typeof document === 'undefined') {
    return null;
  }
  return document.documentElement;
}
