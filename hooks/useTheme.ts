'use client';

import { useCallback, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import type { StorageLike } from '../lib/storage';
import { applyTheme, readThemePreference, writeThemePreference, type ThemePreference } from '../lib/theme';

function subscribe(): () => void {
  return () => {};
}

function serverPreference(): ThemePreference {
  return 'system';
}

export function useTheme(storage?: StorageLike | null) {
  const stored = useSyncExternalStore(subscribe, () => readThemePreference(storage), serverPreference);
  const [choice, setChoice] = useState<ThemePreference | null>(null);
  const preference = choice ?? stored;

  useLayoutEffect(() => {
    applyTheme(preference);
  }, [preference]);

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
