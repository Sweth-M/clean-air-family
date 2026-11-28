/**
 * Static file serving tuned for a tiny app: every public file is read once at startup,
 * compressed once (brotli and gzip), and then served from memory with an ETag, so
 * requests cost no disk reads and no per-request compression. Only index.html, js/*.js
 * and css/*.css are ever served.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { extname, join } from 'node:path';
import { brotliCompressSync, gzipSync, constants } from 'node:zlib';
import { send } from './http.js';

const TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
});
const MIN_COMPRESS_BYTES = 512;
const CACHE_CONTROL = 'public, max-age=300';

/** Lists the public files as URL paths, e.g. ['/', '/js/app.js', '/css/styles.css']. */
function publicPaths(root) {
  const urls = ['/index.html'];
  for (const dir of ['js', 'css']) {
    for (const name of readdirSync(join(root, dir))) if (TYPES[extname(name)]) urls.push(`/${dir}/${name}`);
  }
  return urls;
}

function buildEntry(root, url) {
  const raw = readFileSync(join(root, url));
  const compress = raw.length >= MIN_COMPRESS_BYTES;
  return {
    type: TYPES[extname(url)],
    etag: `"${createHash('sha1').update(raw).digest('base64url').slice(0, 20)}"`,
    identity: raw,
    br: compress ? brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }) : null,
    gzip: compress ? gzipSync(raw, { level: 9 }) : null,
  };
}

/** Picks the best encoding the client accepts. */
export function chooseEncoding(acceptEncoding = '', entry) {
  const accepted = String(acceptEncoding).split(',').map((s) => s.split(';')[0].trim().toLowerCase());
  if (entry.br && accepted.includes('br')) return 'br';
  if (entry.gzip && accepted.includes('gzip')) return 'gzip';
  return 'identity';
}

/**
 * @param {string} root project directory containing index.html, js/ and css/
 * @returns {(req, res, pathname: string) => void} request handler for GET/HEAD
 */
export function createStaticHandler(root) {
  const files = new Map(publicPaths(root).map((url) => [url, buildEntry(root, url)]));
  files.set('/', files.get('/index.html'));

  return function serveStatic(req, res, pathname) {
    const entry = files.get(pathname);
    if (!entry) return send(res, 404, 'Not found');

    const baseHeaders = { 'Content-Type': entry.type, 'Cache-Control': CACHE_CONTROL, ETag: entry.etag, Vary: 'Accept-Encoding' };
    if (req.headers['if-none-match'] === entry.etag) return send(res, 304, '', baseHeaders);

    const encoding = chooseEncoding(req.headers['accept-encoding'], entry);
    const body = encoding === 'identity' ? entry.identity : entry[encoding];
    const headers = { ...baseHeaders, 'Content-Length': body.length };
    if (encoding !== 'identity') headers['Content-Encoding'] = encoding;
    return send(res, 200, req.method === 'HEAD' ? '' : body, headers);
  };
}
