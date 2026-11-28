/**
 * Zero-dependency server: serves the static app and POST /api/explain (Gemini).
 *   GEMINI_API_KEY   required for AI explanations (the app works without it); a Render
 *                    Secret File named GEMINI_API_KEY also works
 *   GEMINI_MODEL     optional, default gemini-3.6-flash
 *   PORT             default 8080
 *
 * Modules: server/http.js (responses, JSON body, client id), server/static.js (in-memory
 * compressed files), server/explain.js (Gemini layer), server/ratelimit.js, server/cache.js,
 * server/secrets.js (API key lookup).
 */
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { explainPlan, DEFAULT_MODEL } from './server/explain.js';
import { RateLimiter } from './server/ratelimit.js';
import { TtlCache } from './server/cache.js';
import { send, sendJson, readJson, clientId } from './server/http.js';
import { createStaticHandler } from './server/static.js';
import { readApiKey, keySource, customEnvNames } from './server/secrets.js';

export { readApiKey, keySource, customEnvNames };

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)));

export function createAppServer({
  fetchImpl = globalThis.fetch,
  apiKey = readApiKey(),
  model = process.env.GEMINI_MODEL || DEFAULT_MODEL,
  limiter = new RateLimiter(),
  cache = new TtlCache(),
} = {}) {
  const serveStatic = createStaticHandler(ROOT);
  return createServer(async (req, res) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
    } catch {
      return send(res, 400, 'Bad request');
    }

    if (pathname === '/api/explain') {
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'Use POST.' });
      if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) return sendJson(res, 415, { error: 'Send JSON.' });
      if (!limiter.allow(clientId(req))) return sendJson(res, 429, { error: 'Too many requests. Please wait a minute.' });
      try {
        const result = await explainPlan(await readJson(req), { fetchImpl, apiKey, model, cache });
        if (!result.ok && result.detail) console.error(`Gemini call failed: ${result.detail}`);
        return result.ok ? sendJson(res, 200, { text: result.text }) : sendJson(res, result.status, { error: result.error });
      } catch (err) {
        return sendJson(res, err.status ?? 500, { error: err.status ? 'Invalid request.' : 'Server error.' });
      }
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
    return serveStatic(req, res, pathname);
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 8080;
  createAppServer().listen(port, () => {
    console.log(`Listening on :${port}${readApiKey() ? ` (Gemini key found via ${keySource()})` : ' (no GEMINI_API_KEY: AI explanations disabled)'}`);
    console.log(`Custom environment variable names seen by the app: ${customEnvNames().join(' | ') || '(none)'}`);
  });
}
