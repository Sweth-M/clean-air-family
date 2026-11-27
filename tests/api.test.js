import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseGeocode, parseAirQuality, fetchLiveAir, LookupError } from '../js/api.js';

const geo = { results: [{ name: 'Delhi', admin1: 'Delhi', country: 'India', latitude: 28.65, longitude: 77.23 }] };
const air = {
  current: { pm2_5: 140.4, pm10: 210.6 },
  hourly: {
    time: ['2026-11-28T00:00', '2026-11-28T01:00', '2026-11-28T02:00'],
    pm2_5: [120, null, 110.4],
  },
};

const fakeFetch = (routes) => async (url) => {
  const host = new URL(url).host;
  const hit = routes[host];
  if (!hit) throw new Error('network down');
  return { ok: hit.ok ?? true, status: hit.status ?? 200, json: async () => hit.body };
};

test('parseGeocode builds a readable place name and rejects empty results', () => {
  assert.deepEqual(parseGeocode(geo), { name: 'Delhi, Delhi, India', latitude: 28.65, longitude: 77.23 });
  assert.equal(parseGeocode({}), null);
  assert.equal(parseGeocode({ results: [{ name: 'X' }] }), null);
});

test('parseGeocode prefers an Indian match over a higher-ranked foreign one', () => {
  const json = {
    results: [
      { name: 'Bangalore Town', admin1: 'Sindh', country: 'Pakistan', country_code: 'PK', latitude: 24.9, longitude: 67.0 },
      { name: 'Bengaluru', admin1: 'Karnataka', country: 'India', country_code: 'IN', latitude: 12.97, longitude: 77.59 },
    ],
  };
  assert.equal(parseGeocode(json).name, 'Bengaluru, Karnataka, India');
  assert.equal(parseGeocode({ results: [json.results[0]] }).name, 'Bangalore Town, Sindh, Pakistan', 'falls back to first result');
});

test('parseAirQuality rounds values and drops null hours', () => {
  const r = parseAirQuality(air);
  assert.equal(r.pm25, 140);
  assert.equal(r.pm10, 211);
  assert.deepEqual(r.hourly, [{ hour: 0, pm25: 120 }, { hour: 2, pm25: 110 }]);
  assert.equal(parseAirQuality({ current: {} }), null);
  assert.equal(parseAirQuality(null), null);
});

test('fetchLiveAir combines geocoding and air data', async () => {
  const f = fakeFetch({
    'geocoding-api.open-meteo.com': { body: geo },
    'air-quality-api.open-meteo.com': { body: air },
  });
  const r = await fetchLiveAir('  Delhi ', f);
  assert.equal(r.place, 'Delhi, Delhi, India');
  assert.equal(r.pm25, 140);
});

test('fetchLiveAir validates the city before touching the network', async () => {
  const f = async () => assert.fail('network must not be called');
  await assert.rejects(() => fetchLiveAir('', f), LookupError);
  await assert.rejects(() => fetchLiveAir('x'.repeat(81), f), LookupError);
});

test('fetchLiveAir reports unknown places, HTTP errors and network failures', async () => {
  await assert.rejects(
    () => fetchLiveAir('Nowhere', fakeFetch({ 'geocoding-api.open-meteo.com': { body: {} } })),
    /No place found/,
  );
  await assert.rejects(
    () => fetchLiveAir('Delhi', fakeFetch({ 'geocoding-api.open-meteo.com': { ok: false, status: 500, body: {} } })),
    /returned an error \(500\)/,
  );
  await assert.rejects(() => fetchLiveAir('Delhi', fakeFetch({})), /Could not reach/);
});

test('city text is URL-encoded, not interpolated', async () => {
  let seen = '';
  const f = async (url) => {
    seen = url;
    return { ok: true, status: 200, json: async () => ({}) };
  };
  await assert.rejects(() => fetchLiveAir('a&b=c#x', f));
  assert.ok(seen.includes('name=a%26b%3Dc%23x'));
});
