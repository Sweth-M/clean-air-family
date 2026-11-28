/**
 * Tunable constants and documented assumptions.
 * Everything the engine treats as an estimate lives here so it can be reviewed
 * and changed in one place. Values are rounded, indicative figures, not measurements.
 */

/** India CPCB AQI categories. `level` drives every recommendation. */
export const CPCB_BANDS = Object.freeze([
  { id: 'good', label: 'Good', max: 50, level: 0 },
  { id: 'satisfactory', label: 'Satisfactory', max: 100, level: 1 },
  { id: 'moderate', label: 'Moderate', max: 200, level: 2 },
  { id: 'poor', label: 'Poor', max: 300, level: 3 },
  { id: 'very-poor', label: 'Very Poor', max: 400, level: 4 },
  { id: 'severe', label: 'Severe', max: Infinity, level: 5 },
]);

/** CPCB breakpoints: [concLow, concHigh, aqiLow, aqiHigh]. PM2.5 and PM10 in ug/m3 (24h). */
export const PM25_BREAKPOINTS = Object.freeze([
  [0, 30, 0, 50],
  [31, 60, 51, 100],
  [61, 90, 101, 200],
  [91, 120, 201, 300],
  [121, 250, 301, 400],
  [251, 380, 401, 500],
]);

export const PM10_BREAKPOINTS = Object.freeze([
  [0, 50, 0, 50],
  [51, 100, 51, 100],
  [101, 250, 101, 200],
  [251, 350, 201, 300],
  [351, 430, 301, 400],
  [431, 510, 401, 500],
]);

/**
 * Travel modes. Per passenger-km, indicative.
 *  co2: grams CO2 per km, exposure: share of ambient PM2.5 breathed in,
 *  breathing: m3/hour inhaled while travelling, speed: urban km/h.
 */
export const MODES = Object.freeze({
  wfh: { label: 'Work/study from home', phrase: 'working from home', co2: 0, exposure: 0, breathing: 0, speed: 1, input: true },
  walk: { label: 'Walk', phrase: 'walking', co2: 0, exposure: 1, breathing: 1.5, speed: 5, input: true },
  cycle: { label: 'Cycle', phrase: 'cycling', co2: 0, exposure: 1, breathing: 2.5, speed: 15, input: true },
  twowheeler: { label: 'Motorcycle / scooter', phrase: 'a motorcycle or scooter', co2: 45, exposure: 1, breathing: 0.8, speed: 25, input: true },
  car_petrol: { label: 'Petrol or CNG car (alone)', phrase: 'a petrol or CNG car', co2: 170, exposure: 0.6, breathing: 0.6, speed: 22, input: true },
  car_diesel: { label: 'Diesel car (alone)', phrase: 'a diesel car', co2: 160, exposure: 0.6, breathing: 0.6, speed: 22, input: true },
  car_ev: { label: 'Electric car', phrase: 'an electric car', co2: 100, exposure: 0.6, breathing: 0.6, speed: 22, input: true },
  bus: { label: 'Bus', phrase: 'the bus', co2: 40, exposure: 0.8, breathing: 0.7, speed: 18, input: true },
  metro: { label: 'Metro / train', phrase: 'the metro or train', co2: 35, exposure: 0.5, breathing: 0.7, speed: 30, input: true },
  carpool: { label: 'Car pool (2 people)', phrase: 'a two-person car pool', co2: 85, exposure: 0.6, breathing: 0.6, speed: 22, input: false },
});

export const COOKING_FUELS = Object.freeze({
  lpg: 'LPG / PNG gas',
  induction: 'Induction / electric',
  biomass: 'Wood, charcoal or dung cakes',
});

export const PUBLIC_TRANSPORT = Object.freeze({
  none: 'Not available',
  bus: 'Bus',
  metro: 'Metro / train',
});

/** Breathing rate (m3/h) for non-commute outdoor time such as school drop or play. */
export const OUTDOOR_BREATHING = 1.2;

/** Assumed real-world particle reduction of a well-fitted N95/FFP2 respirator. */
export const MASK_REDUCTION = 0.6;

/** Walking or cycling is suggested instead of vehicles up to this one-way distance. */
export const SHORT_TRIP_KM = 2;

/** A swap is only suggested when it cuts CO2 by at least this share. */
export const MIN_CO2_SAVING_SHARE = 0.2;

/** Daylight window searched for the cleanest and dirtiest hours. */
export const WINDOW = Object.freeze({ from: 6, to: 21, length: 2 });

export const LIMITS = Object.freeze({
  pm25: [0, 1000],
  pm10: [0, 2000],
  aqi: [0, 999],
  distanceKm: [0, 200],
  daysPerWeek: [0, 7],
  outdoorMinutes: [0, 720],
});

export const DISCLAIMER =
  'General guidance based on CPCB AQI categories. It is not medical advice. ' +
  'Follow your doctor’s plan if anyone in the family has a lung or heart condition.';

/** Travel modes that are already low-emission, so no swap is suggested for them. */
export const LOW_EMISSION_MODES = Object.freeze(['wfh', 'walk', 'cycle', 'metro']);
