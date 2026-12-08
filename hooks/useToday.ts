'use client';

import { useEffect, useState } from 'react';
import { millisecondsUntilLocalMidnight, todayLocalISO } from '../lib/domain';

export type TodayClock = () => Date;

// Today is applied after mount. The static export must not freeze the build
// date, and the server HTML must match the first client render.
export function useToday(clock?: TodayClock): string {
  const [today, setToday] = useState('');

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let active = true;

    const readNow = () => (clock ? clock() : new Date());

    const refresh = () => {
      if (!active) {
        return;
      }
      const date = readNow();
      setToday(todayLocalISO(date));
      clearTimeout(timer);
      timer = setTimeout(refresh, millisecondsUntilLocalMidnight(date));
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        refresh();
      }
    };

    const onFocus = () => {
      refresh();
    };

    refresh();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);

    return () => {
      active = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
    };
  }, [clock]);

  return today;
}
