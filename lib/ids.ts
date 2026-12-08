export function createId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // Fall through to the non-secure id used on file:// and older browsers.
  }
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}
