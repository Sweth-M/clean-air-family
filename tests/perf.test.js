import { test } from 'node:test';
import assert from 'node:assert/strict';
import { get as httpGet } from 'node:http';
import { gunzipSync, brotliDecompressSync } from 'node:zlib';
import { createAppServer } from '../server.js';
import { TtlCache } from '../server/cache.js';
import { createMemo } from '../js/memo.js';
import { requestExplanation } from '../js/explain.js';
import { explainPlan } from '../server/explain.js';
import { chooseEncoding } from '../server/static.js';

async function withServer(options, fn) {
  const server = createAppServer({ limiter: { allow: () => true }, ...options });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    await new Promise((r) => server.close(r));
  }
}

const get = (url, headers = {}) => fetch(url, { headers: { 'accept-encoding': 'identity', ...headers } });

function rawGet(url, headers) {
  return new Promise((resolve, reject) => {
    httpGet(url, { headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    }).on('error', reject);
  });
}

test('static files are served compressed with brotli or gzip when accepted', async () => {
  await withServer({}, async (base) => {
    const plain = await rawGet(`${base}/js/engine.js`, { 'accept-encoding': 'identity' });
    assert.equal(plain.headers['content-encoding'], undefined);

    const br = await rawGet(`${base}/js/engine.js`, { 'accept-encoding': 'br' });
    assert.equal(br.headers['content-encoding'], 'br');
    assert.ok(br.body.length < plain.body.length / 2, 'brotli should shrink the file a lot');
    assert.deepEqual(brotliDecompressSync(br.body), plain.body);

    const gz = await rawGet(`${base}/js/engine.js`, { 'accept-encoding': 'gzip' });
    assert.equal(gz.headers['content-encoding'], 'gzip');
    assert.deepEqual(gunzipSync(gz.body), plain.body);

    assert.equal(plain.headers.vary, 'Accept-Encoding');
    assert.equal(Number(br.headers['content-length']), br.body.length);
  });
});

test('ETag allows a 304 Not Modified on repeat requests', async () => {
  await withServer({}, async (base) => {
    const first = await get(`${base}/css/styles.css`);
    const etag = first.headers.get('etag');
    assert.match(etag, /^"[\w-]+"$/);
    const again = await get(`${base}/css/styles.css`, { 'if-none-match': etag });
    assert.equal(again.status, 304);
    const changed = await get(`${base}/css/styles.css`, { 'if-none-match': '"other"' });
    assert.equal(changed.status, 200);
  });
});

test('every browser module the page imports is actually served', async () => {
  await withServer({}, async (base) => {
    const seen = new Set();
    const queue = ['/js/app.js'];
    while (queue.length) {
      const path = queue.pop();
      if (seen.has(path)) continue;
      seen.add(path);
      const res = await get(`${base}${path}`);
      assert.equal(res.status, 200, `${path} must be served`);
      const text = await res.text();
      for (const m of text.matchAll(/from '(\.{1,2}\/[^']+)'/g)) queue.push(new URL(m[1], `http://x${path}`).pathname);
    }
    assert.ok(seen.has('/js/engine/aqi.js') && seen.has('/js/engine/advice.js'), 'nested modules are reached');
  });
});

test('only the public files are served', async () => {
  await withServer({}, async (base) => {
    for (const path of ['/server.js', '/package.json', '/server/secrets.js', '/js/', '/js/nope.js', '/../server.js', '/tests/perf.test.js']) {
      assert.equal((await get(`${base}${path}`)).status, 404, path);
    }
    assert.equal((await get(`${base}/`)).status, 200);
    assert.equal((await fetch(`${base}/`, { method: 'HEAD' })).status, 200);
  });
});

test('chooseEncoding prefers brotli, then gzip, and skips tiny files', () => {
  const entry = { br: Buffer.from('b'), gzip: Buffer.from('g') };
  assert.equal(chooseEncoding('gzip, deflate, br', entry), 'br');
  assert.equal(chooseEncoding('gzip', entry), 'gzip');
  assert.equal(chooseEncoding('identity', entry), 'identity');
  assert.equal(chooseEncoding('br', { br: null, gzip: null }), 'identity');
});

test('TtlCache expires entries and evicts the oldest beyond its size cap', () => {
  let t = 0;
  const cache = new TtlCache({ max: 2, ttlMs: 100, now: () => t });
  cache.set('a', 1);
  cache.set('b', 2);
  cache.set('c', 3);
  assert.equal(cache.get('a'), undefined, 'oldest evicted');
  assert.equal(cache.get('c'), 3);
  t = 101;
  assert.equal(cache.get('c'), undefined, 'expired');
});

const body = { input: { aqi: 300, youngChildren: true, cooking: 'lpg', mode: 'car_petrol', distanceKm: 8, daysPerWeek: 5, publicTransport: 'metro', outdoorMinutes: 30 }, language: 'en' };
const okFetch = () => {
  const calls = { n: 0 };
  const fn = async () => {
    calls.n += 1;
    return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: 'Today\nGood advice.' }] } }] }) };
  };
  return { fn, calls };
};

test('identical explain requests are answered from the cache without another Gemini call', async () => {
  const { fn, calls } = okFetch();
  const cache = new TtlCache();
  const a = await explainPlan(body, { fetchImpl: fn, apiKey: 'k', cache });
  const b = await explainPlan(body, { fetchImpl: fn, apiKey: 'k', cache });
  assert.equal(calls.n, 1);
  assert.equal(a.ok && b.ok, true);
  assert.equal(b.cached, true);
  assert.equal(b.text, a.text);
  await explainPlan({ ...body, language: 'hi' }, { fetchImpl: fn, apiKey: 'k', cache });
  assert.equal(calls.n, 2, 'a different language is a different request');
});

test('failed Gemini calls are never cached', async () => {
  const cache = new TtlCache();
  const bad = async () => ({ ok: false, status: 503, json: async () => ({}) });
  const r = await explainPlan(body, { fetchImpl: bad, apiKey: 'k', cache });
  assert.equal(r.ok, false);
  assert.equal(cache.size, 0);
});

test('createMemo expires entries', () => {
  let t = 0;
  const memo = createMemo({ ttlMs: 50, max: 2, now: () => t });
  memo.set('x', 1);
  assert.equal(memo.get('x'), 1);
  t = 60;
  assert.equal(memo.get('x'), undefined);
});

test('the browser client reuses a remembered explanation instead of calling the server again', async () => {
  let calls = 0;
  const fakeFetch = async () => {
    calls += 1;
    return { ok: true, json: async () => ({ text: 'Hello' }) };
  };
  const memo = createMemo();
  const args = { input: { aqi: 300 }, hourly: null, place: '', language: 'en' };
  assert.equal(await requestExplanation(args, fakeFetch, memo), 'Hello');
  assert.equal(await requestExplanation(args, fakeFetch, memo), 'Hello');
  assert.equal(calls, 1);
  await requestExplanation({ ...args, language: 'kn' }, fakeFetch, memo);
  assert.equal(calls, 2);
});
