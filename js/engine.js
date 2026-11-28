/**
 * Pure decision engine. No DOM, no network, no storage, so it is fully unit-testable.
 *
 *   buildPlan(rawInput, { hourly }) -> { ok, errors } | { ok, plan }
 *
 * Modules (js/engine/): aqi (CPCB maths), validation, windows (cleanest hours),
 * impact (exposure and CO2), advice (recommendation text), types (JSDoc typedefs).
 */
import { DISCLAIMER } from './constants.js';
import { computeAqi, aqiToPm25, bandForAqi } from './engine/aqi.js';
import { validateInput } from './engine/validation.js';
import { findWindows } from './engine/windows.js';
import { computeImpact } from './engine/impact.js';
import { HEADLINES, outdoorItems, protectionItems, indoorItems, routineItems } from './engine/advice.js';

export { computeAqi, aqiToPm25, bandForAqi } from './engine/aqi.js';
export { validateInput } from './engine/validation.js';
export { findWindows, formatHour, formatWindow } from './engine/windows.js';
export { chooseAlternative } from './engine/impact.js';

/** @typedef {import('./engine/types.js').HouseholdInput} HouseholdInput */
/** @typedef {import('./engine/types.js').HourlyReading} HourlyReading */
/** @typedef {import('./engine/types.js').Plan} Plan */

/**
 * Builds the personalised plan for one household on one day.
 * @param {HouseholdInput} raw form values
 * @param {{hourly?: HourlyReading[]|null}} [options] hourly PM2.5 for the cleanest-window advice
 * @returns {{ok: true, plan: Plan}|{ok: false, errors: import('./engine/types.js').FieldError[]}}
 */
export function buildPlan(raw, { hourly = null } = {}) {
  const checked = validateInput(raw);
  if (!checked.ok) return checked;
  const { input } = checked;

  // validateInput guarantees at least one of PM2.5, PM10 or AQI is present.
  const aqi = /** @type {number} */ (input.aqi ?? computeAqi(input));
  const pm25 = input.pm25 ?? aqiToPm25(aqi);
  const band = bandForAqi(aqi);
  const h = input.household;
  const sens = h.youngChildren || h.seniors || h.condition || h.pregnant;
  const level = Math.min(5, band.level + (sens && band.level >= 2 ? 1 : 0));
  const windows = findWindows(hourly);
  const impact = computeImpact(input, level, windows, pm25);

  const sections = [
    { id: 'outdoor', title: 'Outdoors and school', items: outdoorItems(level, sens, h, windows) },
    { id: 'protect', title: 'Protect yourself when you go out', items: protectionItems(level, h) },
    { id: 'indoor', title: 'Indoor air at home', items: indoorItems(level, input.home, sens, windows) },
    { id: 'routines', title: 'Low-emission family routines', items: routineItems(input, impact) },
  ].filter((s) => s.items.length > 0);

  const raised = level > band.level;
  return {
    ok: true,
    plan: {
      aqi,
      pm25,
      band,
      level,
      raised,
      headline: HEADLINES[level],
      summary: raised
        ? `CPCB category is ${band.label}, but with sensitive family members we treat today as one step worse.`
        : `CPCB category: ${band.label}.`,
      windows,
      sections,
      impact,
      disclaimer: DISCLAIMER,
    },
  };
}
