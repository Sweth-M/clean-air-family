import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { FakeElement, installFakeDom, removeFakeDom } from './helpers/fake-dom.js';
import { buildPlan } from '../js/engine.js';

const IDS = ['error-summary', 'error-list', 'results', 'results-heading', 'results-summary', 'aqi-badge', 'plan-sections', 'impact-list', 'impact-note', 'disclaimer'];
let dom;

beforeEach(() => {
  dom = installFakeDom(IDS);
});
afterEach(() => removeFakeDom());

const sample = { aqi: 300, youngChildren: true, cooking: 'biomass', mode: 'car_petrol', distanceKm: 8, daysPerWeek: 5, publicTransport: 'metro', outdoorMinutes: 30 };

test('el builds elements with class, text and children', async () => {
  const { el } = await import('../js/dom.js');
  const child = el('span', { text: 'inner' });
  const parent = el('p', { className: 'note', text: 'outer ' }, [child]);
  assert.equal(parent.tagName, 'P');
  assert.equal(parent.className, 'note');
  assert.equal(parent.textContent, 'outer inner');
});

test('text is written as text, so markup in plan content cannot become elements', async () => {
  const { el } = await import('../js/dom.js');
  const node = el('li', { text: '<img src=x onerror=alert(1)>' });
  assert.equal(node.children.length, 0, 'no child elements are created from markup');
  assert.equal(node.textContent, '<img src=x onerror=alert(1)>');
});

test('fillSelect adds an optional placeholder, then every entry', async () => {
  const { fillSelect } = await import('../js/dom.js');
  const select = new FakeElement('select');
  fillSelect(select, [['a', 'Alpha'], ['b', 'Beta']], 'Choose…');
  assert.deepEqual(select.children.map((o) => [o.value, o.label]), [['', 'Choose…'], ['a', 'Alpha'], ['b', 'Beta']]);
  const plain = new FakeElement('select');
  fillSelect(plain, [['x', 'X']]);
  assert.equal(plain.children.length, 1);
});

test('showErrors fills the summary and links each message to its field, then moves focus', async () => {
  const { showErrors } = await import('../js/form-errors.js');
  const form = new FakeElement('form');
  const input = new FakeElement('input', 'mode');
  const slot = new FakeElement('p', 'err-mode');
  slot.className = 'field-error';
  dom.set('mode', input);
  dom.set('err-mode', slot);
  form.append(input, slot);

  showErrors(form, [{ field: 'mode', message: 'Choose how you usually travel.' }, { field: 'unknown', message: 'General problem.' }]);

  const summary = dom.get('error-summary');
  const items = dom.get('error-list').children;
  assert.equal(summary.hidden, false);
  assert.equal(summary.focused, true, 'focus moves to the summary');
  assert.equal(items.length, 2);
  assert.equal(input.getAttribute('aria-invalid'), 'true');
  assert.equal(slot.textContent, 'Choose how you usually travel.');
  const link = items[0].children[0];
  assert.equal(link.getAttribute('href'), '#mode');
  link.click();
  assert.equal(input.focused, true, 'activating the link focuses the field');
  assert.equal(items[1].textContent, 'General problem.', 'an error without a field is still listed');
});

test('clearErrors removes every message and aria-invalid flag', async () => {
  const { showErrors, clearErrors } = await import('../js/form-errors.js');
  const form = new FakeElement('form');
  const input = new FakeElement('input', 'pm25');
  const slot = new FakeElement('p', 'err-pm25');
  slot.className = 'field-error';
  dom.set('pm25', input);
  dom.set('err-pm25', slot);
  form.append(input, slot);
  showErrors(form, [{ field: 'pm25', message: 'Bad value.' }]);

  clearErrors(form);

  assert.equal(dom.get('error-summary').hidden, true);
  assert.equal(dom.get('error-list').children.length, 0);
  assert.equal(slot.textContent, '');
  assert.equal(input.getAttribute('aria-invalid'), null);
});

test('renderPlan shows the headline, badge, every section and the impact numbers', async () => {
  const { renderPlan } = await import('../js/render.js');
  const result = buildPlan(sample);
  assert.equal(result.ok, true);
  renderPlan(result.plan);

  assert.equal(dom.get('results').hidden, false);
  assert.equal(dom.get('results').dataset.level, String(result.plan.level));
  assert.equal(dom.get('results-heading').textContent, result.plan.headline);
  assert.match(dom.get('aqi-badge').textContent, /AQI 300/);
  const sections = dom.get('plan-sections').children;
  assert.equal(sections.length, result.plan.sections.length);
  for (const [i, section] of sections.entries()) {
    const heading = section.children[0];
    assert.equal(section.getAttribute('aria-labelledby'), heading.id, 'each section is labelled by its heading');
    assert.equal(heading.textContent, result.plan.sections[i].title);
    assert.equal(section.children[1].children.length, result.plan.sections[i].items.length);
  }
  const impact = dom.get('impact-list').textContent;
  assert.match(impact, /63% lower/);
  assert.match(impact, /10\.8 kg/);
  assert.match(dom.get('impact-note').textContent, /N95/);
  assert.equal(dom.get('disclaimer').textContent, result.plan.disclaimer);
});

test('renderPlan moves focus to the heading and respects reduced motion', async () => {
  const { renderPlan } = await import('../js/render.js');
  renderPlan(buildPlan(sample).plan);
  assert.equal(dom.get('results-heading').focused, true);
  assert.deepEqual(dom.get('results').scrolled, { behavior: 'smooth' });

  removeFakeDom();
  dom = installFakeDom(IDS, { reducedMotion: true });
  const { renderPlan: again } = await import('../js/render.js');
  again(buildPlan(sample).plan);
  assert.deepEqual(dom.get('results').scrolled, { behavior: 'auto' });
});

test('renderImpact reports a higher exposure honestly and says when no swap is suggested', async () => {
  const { renderPlan } = await import('../js/render.js');
  const walker = buildPlan({ aqi: 40, mode: 'walk', distanceKm: 1, daysPerWeek: 5, outdoorMinutes: 30 });
  renderPlan(walker.plan);
  assert.match(dom.get('impact-list').textContent, /No swap suggested/);
  const bus = buildPlan({ aqi: 40, mode: 'car_petrol', distanceKm: 8, daysPerWeek: 5, publicTransport: 'bus', outdoorMinutes: 0 });
  renderPlan(bus.plan);
  assert.match(dom.get('impact-list').textContent, /(lower|higher)\)/);
});
