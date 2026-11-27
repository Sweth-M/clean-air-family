/** Small in-memory fixed-window rate limiter: per client, plus a global cap that protects the API budget. */
export class RateLimiter {
  constructor({ perClient = 8, global = 300, windowMs = 60_000, globalWindowMs = 3_600_000, now = Date.now } = {}) {
    this.perClient = perClient;
    this.global = global;
    this.windowMs = windowMs;
    this.globalWindowMs = globalWindowMs;
    this.now = now;
    this.clients = new Map();
    this.globalState = { count: 0, reset: now() + globalWindowMs };
  }

  /** @returns {boolean} true if the request is allowed */
  allow(clientId) {
    const t = this.now();
    if (t >= this.globalState.reset) this.globalState = { count: 0, reset: t + this.globalWindowMs };
    if (this.globalState.count >= this.global) return false;

    let entry = this.clients.get(clientId);
    if (!entry || t >= entry.reset) {
      entry = { count: 0, reset: t + this.windowMs };
      this.clients.set(clientId, entry);
    }
    if (entry.count >= this.perClient) return false;
    entry.count += 1;
    this.globalState.count += 1;
    if (this.clients.size > 5000) this.prune(t);
    return true;
  }

  prune(t = this.now()) {
    for (const [id, e] of this.clients) if (t >= e.reset) this.clients.delete(id);
  }
}
