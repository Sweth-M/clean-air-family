/** Accessible form validation display: inline messages, an error summary and focus management. */
import { $, el } from './dom.js';

/** Removes all validation messages and aria-invalid flags. */
export function clearErrors(form) {
  for (const p of form.querySelectorAll('.field-error')) p.textContent = '';
  for (const i of form.querySelectorAll('[aria-invalid]')) i.removeAttribute('aria-invalid');
  $('error-summary').hidden = true;
  $('error-list').replaceChildren();
}

/**
 * Shows the errors inline and in a summary that takes focus, with a link to each field.
 * @param {HTMLFormElement} form
 * @param {{field: string, message: string}[]} errors
 */
export function showErrors(form, errors) {
  clearErrors(form);
  const list = $('error-list');
  for (const { field, message } of errors) {
    const input = $(field);
    const li = el('li');
    if (input) {
      input.setAttribute('aria-invalid', 'true');
      const a = el('a', { text: message });
      a.setAttribute('href', `#${field}`);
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
