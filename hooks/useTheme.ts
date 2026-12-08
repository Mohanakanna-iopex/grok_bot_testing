'use client';

import { useCallback, useState, useSyncExternalStore } from 'react';
import type { StorageLike } from '../lib/storage';
import { applyTheme, readThemePreference, writeThemePreference, type ThemePreference } from '../lib/theme';

function subscribe(): () => void {
  return () => {};
}

function serverPreference(): ThemePreference {
  return 'system';
}

// theme-init.js is the only pre-paint writer of data-theme. The server snapshot
// is "system", and applying that during hydration overwrites a saved theme.
// The stored choice is read for the toggle buttons. data-theme changes only
// when the user picks a theme.
export function useTheme(storage?: StorageLike | null) {
  const stored = useSyncExternalStore(subscribe, () => readThemePreference(storage), serverPreference);
  const [choice, setChoice] = useState<ThemePreference | null>(null);
  const preference = choice ?? stored;

  const setPreference = useCallback(
    (next: ThemePreference) => {
      setChoice(next);
      applyTheme(next);
      writeThemePreference(next, storage);
    },
    [storage],
  );

  return { preference, setPreference };
}
