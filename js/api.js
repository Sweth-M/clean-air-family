/**
 * Live air-quality lookup using Open-Meteo (no API key, CC BY 4.0).
 * Only two fixed HTTPS hosts are ever contacted, and both are pinned in the CSP.
 * Values are modelled (CAMS) estimates, so users can always override them manually.
 */
const GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const AIR_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const TIMEOUT_MS = 8000;

export class LookupError extends Error {}

/** Picks the best match, preferring Indian places because the app uses India's CPCB scale. */
export function parseGeocode(json, preferCountry = 'IN') {
  const results = Array.isArray(json?.results) ? json.results : [];
  const r = results.find((x) => x?.country_code === preferCountry) ?? results[0];
  if (!r || !Number.isFinite(r.latitude) || !Number.isFinite(r.longitude)) return null;
  return {
    name: [r.name, r.admin1, r.country].filter((p) => typeof p === 'string' && p).join(', '),
    latitude: r.latitude,
    longitude: r.longitude,
  };
}

export function parseAirQuality(json) {
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const pm25 = num(json?.current?.pm2_5);
  const pm10 = num(json?.current?.pm10);
  const times = json?.hourly?.time;
  const values = json?.hourly?.pm2_5;
  const hourly = [];
  if (Array.isArray(times) && Array.isArray(values)) {
    for (let i = 0; i < Math.min(times.length, values.length, 24); i += 1) {
      const hour = Number.parseInt(String(times[i]).slice(11, 13), 10);
      const v = num(values[i]);
      if (Number.isInteger(hour) && v !== null) hourly.push({ hour, pm25: Math.round(v) });
    }
  }
  if (pm25 === null && pm10 === null) return null;
  return { pm25: pm25 === null ? null : Math.round(pm25), pm10: pm10 === null ? null : Math.round(pm10), hourly };
}

async function getJson(url, fetchImpl) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!res.ok) throw new LookupError(`The air-quality service returned an error (${res.status}).`);
    return await res.json();
  } catch (err) {
    if (err instanceof LookupError) throw err;
    throw new LookupError('Could not reach the air-quality service. Check your connection or enter values manually.');
  } finally {
    clearTimeout(timer);
  }
}

/** @param {string} city @param {typeof fetch} [fetchImpl] */
export async function fetchLiveAir(city, fetchImpl = globalThis.fetch) {
  const query = String(city ?? '').trim();
  if (query.length < 2 || query.length > 80) throw new LookupError('Enter a city name between 2 and 80 characters.');

  const geoParams = new URLSearchParams({ name: query, count: '10', language: 'en', format: 'json' });
  const place = parseGeocode(await getJson(`${GEOCODE_URL}?${geoParams}`, fetchImpl));
  if (!place) throw new LookupError(`No place found for “${query}”.`);

  const airParams = new URLSearchParams({
    latitude: String(place.latitude),
    longitude: String(place.longitude),
    current: 'pm2_5,pm10',
    hourly: 'pm2_5',
    forecast_days: '1',
    timezone: 'auto',
  });
  const air = parseAirQuality(await getJson(`${AIR_URL}?${airParams}`, fetchImpl));
  if (!air) throw new LookupError('No air-quality data is available for that place right now.');
  return { place: place.name, ...air };
}
