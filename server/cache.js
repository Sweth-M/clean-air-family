/** Small in-memory cache with a time-to-live and a size cap (oldest entry evicted first). */
export class TtlCache {
  /**
   * @param {{max?: number, ttlMs?: number, now?: () => number}} [options]
   */
  constructor({ max = 200, ttlMs = 60 * 60 * 1000, now = Date.now } = {}) {
    this.max = max;
    this.ttlMs = ttlMs;
    this.now = now;
    this.map = new Map();
  }

  /** @returns {unknown} the cached value, or undefined when missing or expired */
  get(key) {
    const hit = this.map.get(key);
    if (!hit) return undefined;
    if (hit.expires <= this.now()) {
      this.map.delete(key);
      return undefined;
    }
    return hit.value;
  }

  set(key, value) {
    this.map.delete(key);
    this.map.set(key, { value, expires: this.now() + this.ttlMs });
    if (this.map.size > this.max) this.map.delete(this.map.keys().next().value);
  }

  get size() {
    return this.map.size;
  }
}
