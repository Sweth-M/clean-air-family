import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAqi,
  aqiToPm25,
  bandForAqi,
  validateInput,
  findWindows,
  chooseAlternative,
  buildPlan,
  formatWindow,
} from '../js/engine.js';

const base = { pm25: 150, mode: 'car_petrol', distanceKm: 8, publicTransport: 'metro', outdoorMinutes: 30 };
const ids = (plan) => plan.sections.flatMap((s) => s.items.map((i) => i.id));

test('computeAqi follows CPCB PM2.5 breakpoints', () => {
  assert.equal(computeAqi({ pm25: 0 }), 0);
  assert.equal(computeAqi({ pm25: 30 }), 50);
  assert.equal(computeAqi({ pm25: 60 }), 100);
  assert.equal(computeAqi({ pm25: 90 }), 200);
  assert.equal(computeAqi({ pm25: 120 }), 300);
  assert.equal(computeAqi({ pm25: 250 }), 400);
  assert.equal(computeAqi({ pm25: 900 }), 500);
});

test('computeAqi takes the worse of PM2.5 and PM10 and rejects bad input', () => {
  assert.equal(computeAqi({ pm25: 30, pm10: 430 }), 400);
  assert.equal(computeAqi({}), null);
  assert.equal(computeAqi({ pm25: -5 }), null);
  assert.equal(computeAqi({ pm25: Number.NaN }), null);
});

test('aqiToPm25 inverts computeAqi closely', () => {
  for (const pm of [10, 45, 75, 100, 180, 300]) {
    const back = aqiToPm25(computeAqi({ pm25: pm }));
    assert.ok(Math.abs(back - pm) <= 2, `${pm} -> ${back}`);
  }
  assert.equal(aqiToPm25(-1), null);
});

test('bandForAqi maps edges to the right CPCB category', () => {
  assert.equal(bandForAqi(50).id, 'good');
  assert.equal(bandForAqi(51).id, 'satisfactory');
  assert.equal(bandForAqi(300).id, 'poor');
  assert.equal(bandForAqi(301).id, 'very-poor');
  assert.equal(bandForAqi(450).id, 'severe');
});

test('validateInput reports clear field errors', () => {
  const r = validateInput({ distanceKm: '-3', daysPerWeek: '2.5', mode: 'jetpack' });
  assert.equal(r.ok, false);
  const fields = r.errors.map((e) => e.field);
  for (const f of ['distanceKm', 'daysPerWeek', 'mode', 'pm25']) assert.ok(fields.includes(f), f);
});

test('validateInput requires a reading and does not accept carpool as an input mode', () => {
  assert.equal(validateInput({ mode: 'walk' }).ok, false);
  assert.equal(validateInput({ pm25: 50, mode: 'carpool' }).ok, false);
  assert.equal(validateInput({ pm25: 50, mode: 'walk' }).ok, true);
});

test('validateInput does not duplicate the missing-reading error when a reading is invalid', () => {
  const r = validateInput({ pm25: 'abc', mode: 'walk' });
  assert.equal(r.errors.filter((e) => e.field === 'pm25').length, 1);
});

test('findWindows picks cleanest and dirtiest two-hour windows', () => {
  const hourly = [];
  for (let h = 0; h < 24; h += 1) hourly.push({ hour: h, pm25: h >= 12 && h < 14 ? 40 : h >= 7 && h < 9 ? 200 : 100 });
  const w = findWindows(hourly);
  assert.equal(formatWindow(w.best), '12:00–14:00');
  assert.equal(w.best.avgPm25, 40);
  assert.equal(formatWindow(w.worst), '07:00–09:00');
});

test('findWindows returns null for flat, missing or malformed data', () => {
  assert.equal(findWindows(null), null);
  assert.equal(findWindows([]), null);
  assert.equal(findWindows(Array.from({ length: 24 }, (_, hour) => ({ hour, pm25: 80 }))), null);
  assert.equal(findWindows([{ hour: 'x', pm25: 'y' }]), null);
});

test('chooseAlternative follows distance, transport and mode logic', () => {
  assert.equal(chooseAlternative({ mode: 'car_petrol', distanceKm: 0.8, publicTransport: 'none' }), 'walk');
  assert.equal(chooseAlternative({ mode: 'car_petrol', distanceKm: 1.8, publicTransport: 'none' }), 'cycle');
  assert.equal(chooseAlternative({ mode: 'car_petrol', distanceKm: 10, publicTransport: 'metro' }), 'metro');
  assert.equal(chooseAlternative({ mode: 'car_diesel', distanceKm: 10, publicTransport: 'bus' }), 'bus');
  assert.equal(chooseAlternative({ mode: 'car_petrol', distanceKm: 10, publicTransport: 'none' }), 'carpool');
  assert.equal(chooseAlternative({ mode: 'car_ev', distanceKm: 10, publicTransport: 'none' }), null);
  assert.equal(chooseAlternative({ mode: 'metro', distanceKm: 10, publicTransport: 'metro' }), null);
  assert.equal(chooseAlternative({ mode: 'wfh', distanceKm: 10, publicTransport: 'metro' }), null);
  assert.equal(chooseAlternative({ mode: 'twowheeler', distanceKm: 10, publicTransport: 'bus' }), null, 'marginal CO2 gain is not worth suggesting');
});

test('buildPlan returns validation errors instead of throwing', () => {
  const r = buildPlan({});
  assert.equal(r.ok, false);
  assert.ok(r.errors.length > 0);
});

test('good air gives relaxed advice and no mask section', () => {
  const { plan } = buildPlan({ ...base, pm25: 15 });
  assert.equal(plan.level, 0);
  assert.ok(ids(plan).includes('outdoor-ok'));
  assert.ok(!plan.sections.some((s) => s.id === 'protect'));
  assert.ok(ids(plan).includes('ventilate-free'));
});

test('poor air recommends N95, indoor sports and purifier options', () => {
  const { plan } = buildPlan({ ...base, pm25: 100 });
  assert.equal(plan.band.id, 'poor');
  assert.equal(plan.level, 3);
  for (const id of ['mask', 'outdoor-indoors', 'diy-purifier', 'ventilate-generic']) assert.ok(ids(plan).includes(id), id);
});

test('household with a purifier is told to run it instead of building one', () => {
  const { plan } = buildPlan({ ...base, pm25: 100, purifier: 'on' });
  assert.ok(ids(plan).includes('purifier-run'));
  assert.ok(!ids(plan).includes('diy-purifier'));
});

test('sensitive members raise the level by one from Moderate upwards, but not below', () => {
  const moderate = buildPlan({ ...base, pm25: 75, youngChildren: 'on' }).plan;
  assert.equal(moderate.band.id, 'moderate');
  assert.equal(moderate.level, 3);
  assert.equal(moderate.raised, true);
  assert.ok(ids(moderate).includes('mask-kids'));
  assert.ok(ids(moderate).includes('children-extra'));

  const satisfactory = buildPlan({ ...base, pm25: 45, youngChildren: 'on' }).plan;
  assert.equal(satisfactory.level, 1);
  assert.equal(satisfactory.raised, false);
});

test('level never exceeds 5 and severe air says stay indoors', () => {
  const { plan } = buildPlan({ ...base, pm25: 400, condition: 'on', seniors: 'on' });
  assert.equal(plan.level, 5);
  assert.ok(ids(plan).includes('outdoor-stay-in'));
  assert.ok(ids(plan).includes('condition-plan'));
  assert.ok(ids(plan).includes('clean-room'));
});

test('cooking fuel changes indoor advice', () => {
  assert.ok(ids(buildPlan({ ...base, pm25: 100, cooking: 'biomass' }).plan).includes('cooking-biomass'));
  assert.ok(ids(buildPlan({ ...base, pm25: 100, cooking: 'lpg' }).plan).includes('cooking-lpg'));
  assert.ok(ids(buildPlan({ ...base, pm25: 100, cooking: 'induction' }).plan).includes('cooking-induction'));
});

test('live hourly data adds best-time and ventilation-window advice', () => {
  const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour, pm25: hour >= 12 && hour < 14 ? 60 : 160 }));
  const { plan } = buildPlan({ ...base, pm25: 150 }, { hourly });
  assert.ok(ids(plan).includes('best-time'));
  assert.ok(ids(plan).includes('ventilate-window'));
  assert.ok(plan.windows.best.avgPm25 < plan.windows.worst.avgPm25);
});

test('commute swap computes CO2 and exposure savings', () => {
  const { plan } = buildPlan({ ...base, pm25: 150, daysPerWeek: 5 });
  assert.equal(plan.impact.swap.to, 'metro');
  // (170 - 35) g/km * 8 km * 2 trips * 5 days = 10.8 kg
  assert.equal(plan.impact.weeklyCo2SavedKg, 10.8);
  assert.ok(plan.impact.swap.exposureCutPct > 0);
  assert.ok(ids(plan).includes('commute-swap'));
});

test('impact: plan exposure is lower than baseline and a mask is only counted at level 3+', () => {
  const dirty = buildPlan({ ...base, pm25: 150 }).plan.impact;
  assert.equal(dirty.maskApplied, true);
  assert.ok(dirty.planUg < dirty.baselineUg);
  assert.ok(dirty.reductionPct > 0 && dirty.reductionPct <= 100);

  const clean = buildPlan({ ...base, pm25: 20, mode: 'metro' }).plan.impact;
  assert.equal(clean.maskApplied, false);
  assert.equal(clean.weeklyCo2SavedKg, 0);
});

test('impact reports a signed change: a bus swap in clean air can raise personal exposure', () => {
  const { plan } = buildPlan({ pm25: 20, mode: 'car_diesel', distanceKm: 8, publicTransport: 'bus', outdoorMinutes: 0 });
  assert.equal(plan.impact.swap.to, 'bus');
  assert.ok(plan.impact.reductionPct < 0, `expected negative, got ${plan.impact.reductionPct}`);
  assert.ok(plan.impact.weeklyCo2SavedKg > 0);
  const text = plan.sections.flatMap((s) => s.items).find((i) => i.id === 'commute-swap').text;
  assert.match(text, /mainly about emissions/);
  assert.ok(!/a bus commute/.test(text), 'wording must not be specific to buses');
});

test('impact handles zero-exposure households without dividing by zero', () => {
  const { plan } = buildPlan({ pm25: 150, mode: 'wfh', distanceKm: 0, outdoorMinutes: 0 });
  assert.equal(plan.impact.baselineUg, 0);
  assert.equal(plan.impact.reductionPct, 0);
  assert.ok(Number.isFinite(plan.impact.planUg));
});

test('a direct AQI input is respected and PM2.5 is derived for impact maths', () => {
  const { plan } = buildPlan({ aqi: 350, mode: 'bus', distanceKm: 5 });
  assert.equal(plan.aqi, 350);
  assert.equal(plan.band.id, 'very-poor');
  assert.ok(plan.pm25 > 120);
});

test('driver-specific routines appear only for vehicle users', () => {
  assert.ok(ids(buildPlan({ ...base }).plan).includes('no-idling'));
  const walker = buildPlan({ ...base, mode: 'walk' }).plan;
  assert.ok(!ids(walker).includes('no-idling'));
  assert.ok(ids(walker).includes('commute-good'));
});

test('plan always carries a medical disclaimer and the burning rule', () => {
  const { plan } = buildPlan({ ...base });
  assert.match(plan.disclaimer, /not medical advice/i);
  assert.ok(ids(plan).includes('no-burning'));
});

test('hostile strings never reach recommendation text', () => {
  const r = buildPlan({ ...base, mode: 'car_petrol', cooking: '<img src=x onerror=alert(1)>' });
  assert.equal(r.ok, false);
  const ok = buildPlan({ ...base, youngChildren: '<script>' });
  assert.ok(ok.ok);
  assert.ok(!JSON.stringify(ok.plan).includes('<script>'));
});
