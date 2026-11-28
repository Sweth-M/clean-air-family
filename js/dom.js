/** Tiny DOM helpers. All text goes in through textContent, so there is no HTML-injection surface. */

/**
 * Looks up an element by id. Typed `any` on purpose: the page mixes inputs, selects, buttons and
 * sections, and every caller knows which one it asked for.
 * @type {(id: string) => any}
 */
export const $ = (id) => document.getElementById(id);

/**
 * Creates an element with optional class and text, then appends the children.
 * @param {string} tag
 * @param {{className?: string, text?: string}} [options]
 * @param {(Node|string)[]} [children]
 */
export function el(tag, { className, text } = {}, children = []) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  for (const c of children) node.append(c);
  return node;
}

/** Fills a <select> from [value, label] pairs, with an optional empty first option. */
export function fillSelect(select, entries, placeholder) {
  if (placeholder) select.append(new Option(placeholder, ''));
  for (const [value, label] of entries) select.append(new Option(label, value));
}
