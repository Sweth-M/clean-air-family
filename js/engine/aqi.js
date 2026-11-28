/** CPCB AQI maths: sub-indices, PM2.5 to AQI and back, and the category band. */
import { CPCB_BANDS, PM25_BREAKPOINTS, PM10_BREAKPOINTS } from '../constants.js';
import { isNum } from './numbers.js';

function subIndex(conc, breakpoints) {
  if (!isNum(conc) || conc < 0) return null;
  const last = breakpoints[breakpoints.length - 1];
  if (conc >= last[1]) return last[3];
  for (const [cLo, cHi, aLo, aHi] of breakpoints) {
    if (conc <= cHi) {
      const value = ((aHi - aLo) / (cHi - cLo)) * (conc - cLo) + aLo;
      return Math.round(Math.max(value, aLo));
    }
  }
  return last[3];
}

/**
 * CPCB AQI from PM2.5 and/or PM10 (worst sub-index wins). Returns null if neither is usable.
 * @param {{pm25?: number|null, pm10?: number|null}} [readings]
 * @returns {number|null}
 */
export function computeAqi({ pm25, pm10 } = {}) {
  const parts = [subIndex(pm25, PM25_BREAKPOINTS), subIndex(pm10, PM10_BREAKPOINTS)].filter(isNum);
  return parts.length ? Math.max(...parts) : null;
}

/** Approximate PM2.5 (ug/m3) for a CPCB AQI value. Used when the user only knows the AQI. */
export function aqiToPm25(aqi) {
  if (!isNum(aqi) || aqi < 0) return null;
  const last = PM25_BREAKPOINTS[PM25_BREAKPOINTS.length - 1];
  if (aqi >= last[3]) return last[1];
  for (const [cLo, cHi, aLo, aHi] of PM25_BREAKPOINTS) {
    if (aqi <= aHi) return Math.round(((cHi - cLo) / (aHi - aLo)) * (Math.max(aqi, aLo) - aLo) + cLo);
  }
  return last[1];
}

export function bandForAqi(aqi) {
  return CPCB_BANDS.find((b) => aqi <= b.max) ?? CPCB_BANDS[CPCB_BANDS.length - 1];
}
