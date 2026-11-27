/**
 * Zero-dependency server: serves the static app and POST /api/explain (Gemini).
 *   GEMINI_API_KEY   required for AI explanations (the app works without it)
 *   GEMINI_MODEL     optional, default gemini-2.5-flash
 *   PORT             default 8080
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { explainPlan, DEFAULT_MODEL } from './server/explain.js';
import { RateLimiter } from './server/ratelimit.js';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const MAX_BODY = 16 * 1024;
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, { ...SECURITY_HEADERS, ...headers }).end(body);
}
const sendJson = (res, status, obj) => send(res, status, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });

function clientId(req) {
  const fwd = String(req.headers['x-forwarded-for'] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return fwd.at(-1) || req.socket.remoteAddress || 'unknown';
}

function readJson(req) {
  return new Promise((resolveBody, reject) => {
    let size = 0;
    let tooLarge = false;
    const chunks = [];
    req.on('data', (c) => {
      if (tooLarge) return; // keep draining so the client can read our 413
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

async function serveStatic(req, res, pathname) {
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const file = resolve(join(ROOT, normalize(rel)));
  const allowed = file === join(ROOT, 'index.html') || file.startsWith(join(ROOT, 'js') + sep) || file.startsWith(join(ROOT, 'css') + sep);
  const type = TYPES[extname(file)];
  if (!allowed || !type) return send(res, 404, 'Not found');
  try {
    const data = await readFile(file);
    return send(res, 200, req.method === 'HEAD' ? '' : data, { 'Content-Type': type, 'Cache-Control': 'public, max-age=300' });
  } catch {
    return send(res, 404, 'Not found');
  }
}

const SECRET_FILE_PATHS = ['/etc/secrets/GEMINI_API_KEY', '/etc/secrets/gemini_api_key', '/etc/secrets/gemini-api-key'];

/**
 * Reads the API key from the environment, or from a Render "Secret File" when the
 * variable is not set. Tolerates stray whitespace and a common alternative name.
 */
export function readApiKey(env = process.env, readText = (path) => readFileSync(path, 'utf8')) {
  const fromEnv = String(env.GEMINI_API_KEY ?? env.GOOGLE_API_KEY ?? '').trim();
  if (fromEnv) return fromEnv;
  for (const path of SECRET_FILE_PATHS) {
    try {
      const text = String(readText(path)).trim();
      if (text) return text;
    } catch {
      // file not present: try the next location
    }
  }
  return '';
}

/** Where the key came from, for startup diagnostics (never the key itself). */
export function keySource(env = process.env, readText) {
  if (String(env.GEMINI_API_KEY ?? env.GOOGLE_API_KEY ?? '').trim()) return 'environment variable';
  return readApiKey({}, readText) ? 'secret file' : 'none';
}

const SYSTEM_VARS = /^(PATH|HOME|HOSTNAME|PWD|SHLVL|TERM|LANG|PORT|WEB_CONCURRENCY|NODE_ENV|NODE_VERSION|YARN_VERSION|IS_PULL_REQUEST|OLDPWD|_|RENDER.*)$/;

/** Names (never values) of custom environment variables, for startup diagnostics. */
export function customEnvNames(env = process.env) {
  return Object.keys(env).filter((k) => !SYSTEM_VARS.test(k)).sort();
}

export function createAppServer({ fetchImpl = globalThis.fetch, apiKey = readApiKey(), model = process.env.GEMINI_MODEL || DEFAULT_MODEL, limiter = new RateLimiter() } = {}) {
  return createServer(async (req, res) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    } catch {
      return send(res, 400, 'Bad request');
    }

    if (pathname === '/api/explain') {
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'Use POST.' });
      if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) return sendJson(res, 415, { error: 'Send JSON.' });
      if (!limiter.allow(clientId(req))) return sendJson(res, 429, { error: 'Too many requests. Please wait a minute.' });
      try {
        const result = await explainPlan(await readJson(req), { fetchImpl, apiKey, model });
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
