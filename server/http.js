/** Small HTTP helpers shared by the server modules: responses, JSON bodies, client identity. */

export const MAX_BODY = 16 * 1024;

const SECURITY_HEADERS = Object.freeze({
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
});

/** Writes a response with the standard security headers. */
export function send(res, status, body, headers = {}) {
  res.writeHead(status, { ...SECURITY_HEADERS, ...headers }).end(body);
}

/** Writes a JSON response that must never be cached. */
export function sendJson(res, status, obj) {
  send(res, status, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
}

/**
 * Identifies the caller for rate limiting: the last X-Forwarded-For hop (added by the
 * trusted proxy), else the socket address.
 */
export function clientId(req) {
  const fwd = String(req.headers['x-forwarded-for'] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return fwd.at(-1) || req.socket.remoteAddress || 'unknown';
}

/**
 * Reads a JSON body of at most MAX_BODY bytes. Rejects with an error carrying
 * `status` 413 (too large) or 400 (bad JSON). Oversized bodies are drained so the
 * client can read our 413 instead of seeing a reset connection.
 */
export function readJson(req) {
  return new Promise((resolveBody, reject) => {
    let size = 0;
    let tooLarge = false;
    const chunks = [];
    req.on('data', (c) => {
      if (tooLarge) return;
      size += c.length;
      if (size > MAX_BODY) {
        tooLarge = true;
        chunks.length = 0;
        reject(Object.assign(new Error('too large'), { status: 413 }));
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (tooLarge) return;
      try {
        resolveBody(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('bad json'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}
