/**
 * Tiny in-memory memo with a time-to-live and a size cap. It lives only for the page
 * session (nothing is written to storage), so the "nothing is stored" promise holds.
 */
export function createMemo({ ttlMs = 10 * 60 * 1000, max = 20, now = Date.now } = {}) {
  const map = new Map();
  return {
    get(key) {
      const hit = map.get(key);
      if (!hit) return undefined;
      if (hit.expires <= now()) {
        map.delete(key);
        return undefined;
      }
      return hit.value;
    },
    set(key, value) {
      map.delete(key);
      map.set(key, { value, expires: now() + ttlMs });
      if (map.size > max) map.delete(map.keys().next().value);
    },
  };
}
