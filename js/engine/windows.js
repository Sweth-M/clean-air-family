/** Cleanest and dirtiest parts of the day, from hourly PM2.5. */
import { WINDOW } from '../constants.js';
import { isNum } from './numbers.js';

/** @typedef {import('./types.js').HourlyReading} HourlyReading */

/**
 * Finds the cleanest and dirtiest consecutive-hour windows in the daylight span.
 * @param {HourlyReading[]|null} hourly
 * @returns {import('./types.js').Windows|null} null when data is missing or every window is the same
 */
export function findWindows(hourly, { from = WINDOW.from, to = WINDOW.to, length = WINDOW.length } = {}) {
  if (!Array.isArray(hourly)) return null;
  const byHour = new Map();
  for (const h of hourly) if (h && Number.isInteger(h.hour) && isNum(h.pm25)) byHour.set(h.hour, h.pm25);

  /** @type {import('./types.js').Window|null} */
  let best = null;
  /** @type {import('./types.js').Window|null} */
  let worst = null;
  for (let start = from; start + length <= to; start += 1) {
    let sum = 0;
    let complete = true;
    for (let k = 0; k < length; k += 1) {
      if (!byHour.has(start + k)) {
        complete = false;
        break;
      }
      sum += byHour.get(start + k) ?? 0;
    }
    if (!complete) continue;
    const win = { startHour: start, endHour: start + length, avgPm25: Math.round(sum / length) };
    if (!best || win.avgPm25 < best.avgPm25) best = win;
    if (!worst || win.avgPm25 > worst.avgPm25) worst = win;
  }
  if (!best || !worst || best.startHour === worst.startHour) return null;
  return { best, worst };
}

export const formatHour = (h) => `${String(h).padStart(2, '0')}:00`;
export const formatWindow = (w) => `${formatHour(w.startHour)}–${formatHour(w.endHour)}`;
