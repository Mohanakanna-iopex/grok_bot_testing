export const MOTION = {
  enterMs: 180,
  toggleMs: 150,
  exitMs: 180,
  themeMs: 200,
  badgeMs: 180,
} as const;

export function motionDuration(ms: number, reduced: boolean): string {
  return reduced ? '0.01ms' : ms + 'ms';
}

export function prefersReducedMotion(media?: { matches: boolean } | null): boolean {
  if (media) {
    return media.matches;
  }
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

// Exit clones are visual only. Without matchMedia (unit tests, and any
// browser that cannot say) there is no clone, so a deleted title is not
// left in the document. Reduced motion also skips the clone.
export function allowTaskExitMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches === false;
  } catch {
    return false;
  }
}
