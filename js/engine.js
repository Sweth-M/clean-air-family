/**
 * Pure decision engine. No DOM, no network, no storage, so it is fully unit-testable.
 *
 *   buildPlan(rawInput, { hourly }) -> { ok, errors } | { ok, plan }
 */
import {
  CPCB_BANDS,
  PM25_BREAKPOINTS,
  PM10_BREAKPOINTS,
  MODES,
  COOKING_FUELS,
  PUBLIC_TRANSPORT,
  OUTDOOR_BREATHING,
  MASK_REDUCTION,
  SHORT_TRIP_KM,
  MIN_CO2_SAVING_SHARE,
  WINDOW,
  LIMITS,
  DISCLAIMER,
} from './constants.js';

/**
 * @typedef {Object} HouseholdInput  Raw form values (strings or numbers); validateInput normalises them.
 * @property {number|string} [pm25]  PM2.5 in µg/m³
 * @property {number|string} [pm10]  PM10 in µg/m³
 * @property {number|string} [aqi]   AQI entered directly
 * @property {boolean} [youngChildren]  children under 12 live here
 * @property {boolean} [seniors]        adults over 60
 * @property {boolean} [condition]      asthma, lung or heart condition
 * @property {boolean} [pregnant]
 * @property {boolean} [purifier]       the home has an air purifier
 * @property {string} [cooking]         key of COOKING_FUELS
 * @property {string} [mode]            key of MODES (how the household usually travels)
 * @property {number|string} [distanceKm]
 * @property {number|string} [daysPerWeek]
 * @property {string} [publicTransport] key of PUBLIC_TRANSPORT
 * @property {number|string} [outdoorMinutes]
 *
 * @typedef {Object} HourlyReading  One hour of modelled PM2.5.
 * @property {number} hour  0 to 23
 * @property {number} pm25
 *
 * @typedef {Object} Impact  Exposure and emissions estimate for the plan.
 * @property {number} baselineUg  PM2.5 breathed on an unchanged day (µg)
 * @property {number} planUg      PM2.5 breathed when the plan is followed (µg)
 * @property {number} reductionPct  signed: positive means lower exposure
 * @property {number} weeklyCo2SavedKg
 * @property {boolean} swap         a commute swap is suggested
 * @property {boolean} maskApplied  the estimate assumes a well-fitted N95
 *
 * @typedef {Object} Plan  The result of a successful buildPlan call.
 * @property {number} aqi
 * @property {{label: string}} band  CPCB category
 * @property {number} level          0 to 5, raised one step for sensitive households
 * @property {string} headline
 * @property {string} summary
 * @property {{id: string, title: string, items: {text: string}[]}[]} sections
 * @property {Impact} impact
 * @property {string} disclaimer
 */

/* ------------------------------------------------------------------ AQI */

function isNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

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

/** CPCB AQI from PM2.5 and/or PM10 (worst sub-index wins). Returns null if neither is usable. */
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

/* ----------------------------------------------------------- validation */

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

/** Validates and normalises raw form values. Never throws. */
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

/* ------------------------------------------------------ time windows */

/**
 * Finds the cleanest and dirtiest consecutive-hour windows in the daylight span.
 * @param {HourlyReading[]} hourly
 * @returns {{best:object, worst:object}|null}
 */
export function findWindows(hourly, { from = WINDOW.from, to = WINDOW.to, length = WINDOW.length } = {}) {
  if (!Array.isArray(hourly)) return null;
  const byHour = new Map();
  for (const h of hourly) if (h && Number.isInteger(h.hour) && isNum(h.pm25)) byHour.set(h.hour, h.pm25);

  let best = null;
  let worst = null;
  for (let start = from; start + length <= to; start += 1) {
    let sum = 0;
    let complete = true;
    for (let k = 0; k < length; k += 1) {
      if (!byHour.has(start + k)) {
        complete = false;
        break;
      }
      sum += byHour.get(start + k);
    }
    if (!complete) continue;
    const win = { startHour: start, endHour: start + length, avgPm25: Math.round(sum / length) };
    if (!best || win.avgPm25 < best.avgPm25) best = win;
    if (!worst || win.avgPm25 > worst.avgPm25) worst = win;
  }
  if (!best || best.startHour === worst.startHour) return null;
  return { best, worst };
}

export const formatHour = (h) => `${String(h).padStart(2, '0')}:00`;
export const formatWindow = (w) => `${formatHour(w.startHour)}–${formatHour(w.endHour)}`;

/* ------------------------------------------------------------ impact */

const round1 = (n) => Math.round(n * 10) / 10;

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
  if (['wfh', 'walk', 'cycle', 'metro'].includes(mode) || distanceKm <= 0) return null;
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

function computeImpact(input, level, windows, pm25) {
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

/* --------------------------------------------------- recommendations */

const HEADLINES = [
  'Air is good today',
  'Air is acceptable today',
  'Air is moderately polluted: take light precautions',
  'Air is poor: change today’s routine',
  'Air is very poor: keep exposure to a minimum',
  'Severe smog: stay indoors',
];

function item(id, text) {
  return { id, text };
}

function outdoorItems(level, sens, h, windows) {
  const items = [];
  if (level === 0) items.push(item('outdoor-ok', 'Air is good. Normal outdoor play, exercise and school activities are fine.'));
  if (level === 1) {
    items.push(item('outdoor-ok', 'Outdoor activity is fine for most people.'));
    if (h.condition) items.push(item('watch-symptoms', 'Anyone with asthma or a heart condition should watch for symptoms and carry their medicines.'));
  }
  if (level === 2) {
    items.push(item('outdoor-limit', 'Keep long or intense outdoor exercise short and take breaks. Prefer lighter activity.'));
  }
  if (level === 3) {
    items.push(item('outdoor-indoors', 'Move exercise, PE and play indoors. Keep outdoor trips short and necessary.'));
  }
  if (level === 4) {
    items.push(item('outdoor-avoid', 'Avoid outdoor exercise and play. Ask the school to hold sports and assembly indoors.'));
  }
  if (level === 5) {
    items.push(item('outdoor-stay-in', 'Stay indoors. Go out only for essential trips, wearing a fitted N95/FFP2 respirator.'));
  }
  if (level >= 2 && sens && !h.youngChildren) {
    items.push(item('sensitive-extra', 'Sensitive family members should take the more cautious option today.'));
  }
  if (level >= 2 && h.youngChildren) {
    items.push(item('children-extra', 'Children breathe faster for their size, so keep their outdoor time shortest of all.'));
  }
  if (level >= 2 && h.seniors) {
    items.push(item('seniors-extra', 'Older adults should skip early-morning walks, when smog is usually densest, and walk indoors instead.'));
  }
  if (level >= 2 && h.pregnant) {
    items.push(item('pregnancy-extra', 'During pregnancy, avoid busy roads and long outdoor spells today.'));
  }
  if (level >= 2 && h.condition) {
    items.push(
      item(
        'condition-plan',
        'Keep reliever medicines within reach and follow your doctor’s action plan. Seek medical care for wheezing, chest tightness or breathlessness.',
      ),
    );
  }
  if (level >= 1 && windows) {
    items.push(
      item(
        'best-time',
        `If you must go out, the cleanest window today is ${formatWindow(windows.best)} (about ${windows.best.avgPm25} µg/m³ PM2.5) versus ${formatWindow(windows.worst)} at about ${windows.worst.avgPm25} µg/m³.`,
      ),
    );
  }
  return items;
}

function protectionItems(level, h) {
  if (level < 3) return [];
  const items = [item('mask', 'Wear a well-fitted N95/FFP2 respirator for commutes and outdoor errands. Cloth and surgical masks do not filter fine smog particles well.')];
  if (h.youngChildren) {
    items.push(
      item(
        'mask-kids',
        'Masks are not recommended for babies under 2. For older children, use a child-sized respirator only under supervision, and keep young children indoors as the better option.',
      ),
    );
  }
  return items;
}

function indoorItems(level, home, sens, windows) {
  const items = [];
  if (level <= 1) {
    items.push(item('ventilate-free', 'Open windows to air the home. Cook with the exhaust fan on.'));
  } else if (windows) {
    items.push(
      item(
        'ventilate-window',
        `Keep windows shut around ${formatWindow(windows.worst)}, when smog is heaviest. Air the rooms briefly around ${formatWindow(windows.best)}.`,
      ),
    );
  } else {
    items.push(item('ventilate-generic', 'Keep windows shut in the early morning and evening when smog is heaviest. Air the rooms briefly around midday.'));
  }

  if (level >= 2) {
    items.push(
      home.purifier
        ? item('purifier-run', 'Run your air purifier on auto in the room where the family spends most time, with the door closed. Keep filters on schedule.')
        : item('diy-purifier', 'Build a low-cost Corsi–Rosenthal box: a box fan with four MERV-13 furnace filters taped around it. It cleans a room noticeably.'),
    );
    items.push(item('clean-surfaces', 'Damp-mop and wipe surfaces instead of dry sweeping. Skip incense, mosquito coils and indoor smoking, which add more particles.'));
    items.push(item('plants-myth', 'Indoor plants do not clean air meaningfully. Do not rely on them in place of ventilation control or filtration.'));
  }
  if (level >= 3 && sens) {
    items.push(item('clean-room', `Make one bedroom a clean-air room: seal gaps with weather strips, keep the door closed and run ${home.purifier ? 'the purifier' : 'a filter box'} there overnight.`));
  }

  if (home.cooking === 'biomass' && level >= 1) {
    items.push(item('cooking-biomass', 'Cook with a chimney or in a well-ventilated area. Smoke from wood, charcoal or dung cakes adds a lot of PM2.5 indoors.'));
  } else if (home.cooking === 'lpg' && level >= 2) {
    items.push(item('cooking-lpg', 'Run the chimney or exhaust fan while cooking and for 15 minutes after. Keep the kitchen door closed.'));
  } else if (home.cooking === 'induction' && level >= 2) {
    items.push(item('cooking-induction', 'Induction cooking adds little indoor smoke. Still use the exhaust fan when frying.'));
  }
  return items;
}

function routineItems(input, impact) {
  const { commute, household: h } = input;
  const items = [];
  const driving = commute.mode === 'twowheeler' || commute.mode.startsWith('car_');

  if (impact.swap) {
    const from = MODES[impact.swap.from].phrase;
    const to = MODES[impact.swap.to].phrase;
    const parts = [
      `Switch your ${commute.distanceKm} km commute from ${from} to ${to} (about ${impact.swap.minutesOneWay} min each way)`,
    ];
    if (impact.weeklyCo2SavedKg > 0) parts.push(`to save about ${impact.weeklyCo2SavedKg} kg of CO₂ a week`);
    items.push(item('commute-swap', parts.join(' ') + (impact.swap.exposureCutPct > 0 ? ` and cut your commute exposure by about ${impact.swap.exposureCutPct}%.` : '. This is mainly about emissions, since travelling in the open air can expose you to somewhat more pollution than a closed car.')));
  } else if (['wfh', 'walk', 'cycle', 'metro'].includes(commute.mode)) {
    items.push(item('commute-good', 'Your usual way of travelling is already low-emission. Keep it up.'));
  }

  if (driving) {
    items.push(item('no-idling', 'Switch the engine off at long red lights and at school gates. Idling adds avoidable exhaust where children gather.'));
    items.push(item('puc', 'Keep the vehicle serviced and its pollution-under-control (PUC) certificate valid.'));
    items.push(item('trip-chain', 'Combine errands into one trip instead of several short drives.'));
  }
  if (h.youngChildren && commute.mode.startsWith('car_')) {
    items.push(item('school-carpool', 'Share the school run with neighbours to cut vehicles at the school gate.'));
  }
  items.push(item('no-burning', 'Never burn leaves, garbage or coal/wood for warmth. Use layers, blankets or electric heating instead.'));
  return items;
}

/* ------------------------------------------------------------ public */

/**
 * Builds the personalised plan for one household on one day.
 * @param {HouseholdInput} raw form values
 * @param {{hourly?: HourlyReading[]|null}} [options] hourly PM2.5 for the cleanest-window advice
 * @returns {{ok: true, plan: Plan}|{ok: false, errors: {field: string, message: string}[]}}
 */
export function buildPlan(raw, { hourly = null } = {}) {
  const checked = validateInput(raw);
  if (!checked.ok) return checked;
  const { input } = checked;

  const aqi = input.aqi ?? computeAqi(input);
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
