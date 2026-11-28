/**
 * UI glue. All user- and network-derived text is inserted with textContent only,
 * so there is no HTML-injection surface.
 */
import { buildPlan } from './engine.js';
import { fetchLiveAir, LookupError } from './api.js';
import { requestExplanation, ExplainError } from './explain.js';
import { createMemo } from './memo.js';
import { MODES, COOKING_FUELS, PUBLIC_TRANSPORT } from './constants.js';

const $ = (id) => document.getElementById(id);
const form = $('plan-form');
let liveHourly = null; // cleanest-hours data from the latest city lookup
let livePlace = '';
let lastRaw = null;
const airLookups = createMemo({ ttlMs: 10 * 60 * 1000, max: 10 }); // repeat city lookups within a session

function el(tag, { className, text } = {}, children = []) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  for (const c of children) node.append(c);
  return node;
}

function fillSelect(select, entries, placeholder) {
  if (placeholder) select.append(new Option(placeholder, ''));
  for (const [value, label] of entries) select.append(new Option(label, value));
}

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
  const raw = {};
  for (const [k, v] of data.entries()) raw[k] = v;
  return raw;
}

function clearErrors() {
  for (const p of form.querySelectorAll('.field-error')) p.textContent = '';
  for (const i of form.querySelectorAll('[aria-invalid]')) i.removeAttribute('aria-invalid');
  $('error-summary').hidden = true;
  $('error-list').replaceChildren();
}

function showErrors(errors) {
  clearErrors();
  const list = $('error-list');
  for (const { field, message } of errors) {
    const input = $(field);
    const li = el('li');
    if (input) {
      input.setAttribute('aria-invalid', 'true');
      const a = el('a', { text: message });
      a.href = `#${field}`;
      a.addEventListener('click', (e) => { e.preventDefault(); input.focus(); });
      li.append(a);
      const slot = $(`err-${field}`);
      if (slot) slot.textContent = message;
    } else {
      li.textContent = message;
    }
    list.append(li);
  }
  const summary = $('error-summary');
  summary.hidden = false;
  summary.focus();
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
    showErrors(result.errors);
    return;
  }
  clearErrors();
  lastRaw = readForm();
  $('ai-output').replaceChildren();
  $('ai-status').textContent = '';
  render(result.plan);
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
    const text = await requestExplanation({ input, hourly: liveHourly, place: livePlace || lastRaw.city || '', language });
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

function render(plan) {
  const results = $('results');
  results.hidden = false;
  results.dataset.level = String(plan.level);

  $('results-heading').textContent = plan.headline;
  $('results-summary').textContent = plan.summary;

  const badge = $('aqi-badge');
  badge.replaceChildren(
    el('span', { className: 'aqi-number', text: `AQI ${plan.aqi}` }),
    el('span', { className: 'aqi-label', text: `${plan.band.label} (level ${plan.level} of 5 for your household)` }),
  );

  const container = $('plan-sections');
  container.replaceChildren();
  for (const section of plan.sections) {
    const headingId = `sec-${section.id}`;
    const ul = el('ul');
    for (const it of section.items) ul.append(el('li', { text: it.text }));
    const heading = el('h3', { text: section.title });
    heading.id = headingId;
    const sectionEl = el('section', {}, [heading, ul]);
    sectionEl.setAttribute('aria-labelledby', headingId);
    container.append(sectionEl);
  }

  renderImpact(plan.impact);
  $('disclaimer').textContent = plan.disclaimer;
  $('results-heading').focus();
  results.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

function renderImpact(impact) {
  const dl = $('impact-list');
  dl.replaceChildren();
  const rows = [
    ['Estimated PM2.5 you breathe from commute and outdoor time, as usual', `${impact.baselineUg} µg`],
    ['With today’s plan', `${impact.planUg} µg (${Math.abs(impact.reductionPct)}% ${impact.reductionPct >= 0 ? 'lower' : 'higher'})`],
    ['CO₂ saved per week by the suggested commute swap', impact.swap ? `${impact.weeklyCo2SavedKg} kg` : 'No swap suggested'],
  ];
  for (const [term, value] of rows) dl.append(el('div', {}, [el('dt', { text: term }), el('dd', { text: value })]));
  $('impact-note').textContent =
    'Rough estimates from typical travel speeds, breathing rates and emission factors' +
    (impact.maskApplied ? ', assuming a well-fitted N95 cuts exposure by about 60%.' : '.') +
    ' They show direction and scale, not a medical measurement.';
}

init();
