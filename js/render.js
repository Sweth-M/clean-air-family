/** Renders a plan into the results section. Every string goes in through textContent. */
import { $, el } from './dom.js';

/** @param {import('./engine/types.js').Plan} plan */
export function renderPlan(plan) {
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
