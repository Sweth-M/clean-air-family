/** Validates and normalises the raw form values into the shape the engine works with. */
import { MODES, COOKING_FUELS, PUBLIC_TRANSPORT, LIMITS } from '../constants.js';

const truthy = (v) => v === true || v === 'true' || v === 'on' || v === '1' || v === 1;

function optionalNumber(raw, key, errors, { integer = false } = {}) {
  const v = raw[key];
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  const [min, max] = LIMITS[key];
  if (!Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n))) {
    errors.push({ field: key, message: `Enter a ${integer ? 'whole ' : ''}number from ${min} to ${max}.` });
    return null;
  }
  return n;
}

/**
 * Validates and normalises raw form values. Never throws.
 * @param {import('./types.js').HouseholdInput} [raw]
 * @returns {{ok: false, errors: import('./types.js').FieldError[]}|{ok: true, input: import('./types.js').NormalisedInput}}
 */
export function validateInput(raw = {}) {
  const errors = [];
  const pm25 = optionalNumber(raw, 'pm25', errors);
  const pm10 = optionalNumber(raw, 'pm10', errors);
  const aqiIn = optionalNumber(raw, 'aqi', errors);
  const distanceKm = optionalNumber(raw, 'distanceKm', errors) ?? 0;
  const daysPerWeek = optionalNumber(raw, 'daysPerWeek', errors, { integer: true }) ?? 5;
  const outdoorMinutes = optionalNumber(raw, 'outdoorMinutes', errors) ?? 0;

  if (pm25 === null && pm10 === null && aqiIn === null && !errors.some((e) => ['pm25', 'pm10', 'aqi'].includes(e.field))) {
    errors.push({ field: 'pm25', message: 'Enter today’s PM2.5, PM10 or AQI, or look up your city.' });
  }

  const mode = raw.mode ?? '';
  if (!Object.hasOwn(MODES, mode) || !MODES[mode].input) {
    errors.push({ field: 'mode', message: 'Choose how you usually travel.' });
  }
  const cooking = raw.cooking || 'lpg';
  if (!Object.hasOwn(COOKING_FUELS, cooking)) errors.push({ field: 'cooking', message: 'Choose a cooking fuel.' });
  const publicTransport = raw.publicTransport || 'none';
  if (!Object.hasOwn(PUBLIC_TRANSPORT, publicTransport)) {
    errors.push({ field: 'publicTransport', message: 'Choose a public transport option.' });
  }

  if (errors.length) return { ok: false, errors };

  return {
    ok: true,
    input: {
      pm25,
      pm10,
      aqi: aqiIn,
      household: {
        youngChildren: truthy(raw.youngChildren),
        seniors: truthy(raw.seniors),
        condition: truthy(raw.condition),
        pregnant: truthy(raw.pregnant),
      },
      home: { purifier: truthy(raw.purifier), cooking },
      commute: { mode, distanceKm, daysPerWeek, publicTransport },
      outdoorMinutes,
    },
  };
}
