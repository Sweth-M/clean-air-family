/**
 * UI glue. All user- and network-derived text is inserted with textContent only,
 * so there is no HTML-injection surface.
 */
import { buildPlan } from './engine.js';
import { fetchLiveAir, LookupError } from './api.js';
import { requestExplanation, ExplainError } from './explain.js';
import { createMemo } from './memo.js';
import { $, el, fillSelect } from './dom.js';
import { clearErrors, showErrors } from './form-errors.js';
import { renderPlan } from './render.js';
import { MODES, COOKING_FUELS, PUBLIC_TRANSPORT } from './constants.js';

const form = $('plan-form');
/** @type {import('./engine/types.js').HourlyReading[]|null} */
let liveHourly = null; // cleanest-hours data from the latest city lookup
let livePlace = '';
/** @type {Record<string, FormDataEntryValue>|null} */
let lastRaw = null; // the form values behind the plan currently on screen
const airLookups = createMemo({ ttlMs: 10 * 60 * 1000, max: 10 }); // repeat city lookups within a session

function init() {
  fillSelect($('mode'), Object.entries(MODES).filter(([, m]) => m.input).map(([k, m]) => [k, m.label]), 'Choose…');
  fillSelect($('cooking'), Object.entries(COOKING_FUELS));
  fillSelect($('publicTransport'), Object.entries(PUBLIC_TRANSPORT));
  form.addEventListener('submit', onSubmit);
  $('lookup').addEventListener('click', onLookup);
  $('explain').addEventListener('click', onExplain);
  // Manual edits to readings make the fetched hourly series stale.
  for (const id of ['pm25', 'pm10', 'aqi']) $(id).addEventListener('input', () => { liveHourly = null; });
}

function readForm() {
  const data = new FormData(form);
  /** @type {Record<string, FormDataEntryValue>} */
  const raw = {};
  for (const [k, v] of data.entries()) raw[k] = v;
  return raw;
}

async function onLookup() {
  const status = $('lookup-status');
  const button = $('lookup');
  status.textContent = 'Looking up air quality…';
  button.disabled = true;
  try {
    const cityKey = $('city').value.trim().toLowerCase();
    let air = airLookups.get(cityKey);
    if (!air) {
      air = await fetchLiveAir($('city').value);
      airLookups.set(cityKey, air);
    }
    $('pm25').value = air.pm25 ?? '';
    $('pm10').value = air.pm10 ?? '';
    $('aqi').value = '';
    liveHourly = air.hourly.length ? air.hourly : null;
    livePlace = air.place;
    status.textContent = `Loaded modelled air data for ${air.place}. Check it against your local monitor if you can.`;
  } catch (err) {
    status.textContent = err instanceof LookupError ? err.message : 'Something went wrong. Please enter values manually.';
  } finally {
    button.disabled = false;
  }
}

function onSubmit(event) {
  event.preventDefault();
  const result = buildPlan(readForm(), { hourly: liveHourly });
  if (!result.ok) {
    showErrors(form, result.errors);
    return;
  }
  clearErrors(form);
  lastRaw = readForm();
  $('ai-output').replaceChildren();
  $('ai-status').textContent = '';
  renderPlan(result.plan);
}

async function onExplain() {
  if (!lastRaw) return;
  const status = $('ai-status');
  const button = $('explain');
  const language = $('ai-language').value;
  const input = { ...lastRaw };
  delete input.city;
  status.textContent = 'Asking Gemini\u2026';
  button.disabled = true;
  try {
    const text = await requestExplanation({ input, hourly: liveHourly, place: livePlace || String(lastRaw.city ?? ''), language });
    const out = $('ai-output');
    out.lang = language;
    out.replaceChildren(...text.split(/\n{2,}/).map((para) => el('p', { text: para.trim() })).filter((p) => p.textContent));
    status.textContent = 'Explanation ready.';
  } catch (err) {
    status.textContent = err instanceof ExplainError ? err.message : 'Something went wrong. The plan above still applies.';
  } finally {
    button.disabled = false;
  }
}

init();
