/** Exposure and CO2 estimates for the commute and outdoor time, with and without the plan. */
import { MODES, OUTDOOR_BREATHING, MASK_REDUCTION, SHORT_TRIP_KM, MIN_CO2_SAVING_SHARE, LOW_EMISSION_MODES } from '../constants.js';
import { round1 } from './numbers.js';

function commuteMinutesOneWay(modeKey, distanceKm) {
  return modeKey === 'wfh' ? 0 : (distanceKm / MODES[modeKey].speed) * 60;
}

/** Inhaled PM2.5 (ug) for a day's round-trip commute. */
function dailyCommuteDose(modeKey, distanceKm, pm25) {
  const m = MODES[modeKey];
  const hours = (commuteMinutesOneWay(modeKey, distanceKm) * 2) / 60;
  return pm25 * hours * m.breathing * m.exposure;
}

/** Picks a lower-emission way to make the same trip, or null if there is no sensible swap. */
export function chooseAlternative({ mode, distanceKm, publicTransport }) {
  if (LOW_EMISSION_MODES.includes(mode) || distanceKm <= 0) return null;
  const current = MODES[mode];
  let candidate;
  if (distanceKm <= SHORT_TRIP_KM) candidate = distanceKm <= 1 ? 'walk' : 'cycle';
  else if (publicTransport === 'metro') candidate = 'metro';
  else if (publicTransport === 'bus') candidate = 'bus';
  else if (mode.startsWith('car_') && mode !== 'car_ev') candidate = 'carpool';
  else return null;
  if (candidate === mode) return null;
  const saving = (current.co2 - MODES[candidate].co2) / (current.co2 || 1);
  return current.co2 > 0 && saving >= MIN_CO2_SAVING_SHARE ? candidate : null;
}

/**
 * Estimates exposure and emissions for the plan: commute swap, N95 use and cleaner-hour outdoor time.
 * @returns {import('./types.js').Impact}
 */
export function computeImpact(input, level, windows, pm25) {
  const { commute, outdoorMinutes } = input;
  const alt = chooseAlternative(commute);
  const maskApplied = level >= 3;
  const maskFactor = maskApplied ? 1 - MASK_REDUCTION : 1;

  const baseCommute = dailyCommuteDose(commute.mode, commute.distanceKm, pm25);
  const planCommuteRaw = alt ? dailyCommuteDose(alt, commute.distanceKm, pm25) : baseCommute;

  const outdoorHours = outdoorMinutes / 60;
  const baseOutdoor = pm25 * outdoorHours * OUTDOOR_BREATHING;
  const cleanPm = windows ? Math.min(windows.best.avgPm25, pm25) : pm25;
  const planOutdoor = cleanPm * outdoorHours * OUTDOOR_BREATHING;

  const baselineUg = baseCommute + baseOutdoor;
  const planUg = (planCommuteRaw + planOutdoor) * maskFactor;
  // Signed: negative means the plan raises personal exposure (e.g. bus vs car when air is clean).
  const reductionPct = baselineUg > 0 ? Math.round((1 - planUg / baselineUg) * 100) : 0;

  /** @type {import('./types.js').Impact['swap']} */
  let swap = null;
  let weeklyCo2SavedKg = 0;
  if (alt) {
    const grams = (MODES[commute.mode].co2 - MODES[alt].co2) * commute.distanceKm * 2 * commute.daysPerWeek;
    weeklyCo2SavedKg = round1(grams / 1000);
    swap = {
      from: commute.mode,
      to: alt,
      minutesOneWay: Math.round(commuteMinutesOneWay(alt, commute.distanceKm)),
      exposureCutPct: baseCommute > 0 ? Math.round((1 - planCommuteRaw / baseCommute) * 100) : 0,
    };
  }

  return {
    baselineUg: round1(baselineUg),
    planUg: round1(planUg),
    reductionPct,
    weeklyCo2SavedKg,
    maskApplied,
    swap,
  };
}
