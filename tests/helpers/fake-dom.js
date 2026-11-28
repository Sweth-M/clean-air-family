/**
 * A very small stand-in for the browser DOM, just enough for the UI modules (dom.js, form-errors.js,
 * render.js). It lets tests run in Node without a browser or any dependency. Text is only ever
 * stored through `textContent`, mirroring how the real modules write to the page.
 */
export class FakeElement {
  constructor(tag = 'div', id = '') {
    this.tagName = tag.toUpperCase();
    this.id = id;
    this.className = '';
    this.children = [];
    this.attributes = {};
    this.dataset = {};
    this.listeners = {};
    this.hidden = false;
    this.focused = false;
    this.scrolled = null;
    this._text = '';
  }

  get textContent() {
    return this._text + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join('');
  }

  set textContent(value) {
    this._text = String(value);
    this.children = [];
  }

  append(...nodes) {
    this.children.push(...nodes);
  }

  replaceChildren(...nodes) {
    this._text = '';
    this.children = [...nodes];
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  getAttribute(name) {
    return this.attributes[name] ?? null;
  }

  removeAttribute(name) {
    delete this.attributes[name];
  }

  addEventListener(type, fn) {
    (this.listeners[type] ??= []).push(fn);
  }

  click() {
    for (const fn of this.listeners.click ?? []) fn({ preventDefault() {} });
  }

  focus() {
    this.focused = true;
  }

  scrollIntoView(options) {
    this.scrolled = options;
  }

  /** Supports the two selectors the app uses: `.class` and `[attribute]`. */
  querySelectorAll(selector) {
    const matches = (el) => (selector.startsWith('.') ? el.className.split(' ').includes(selector.slice(1)) : selector.startsWith('[') ? selector.slice(1, -1) in el.attributes : false);
    const found = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (typeof child === 'string') continue;
        if (matches(child)) found.push(child);
        walk(child);
      }
    };
    walk(this);
    return found;
  }

  /** All descendant elements with the given tag, in document order. */
  byTag(tag) {
    const out = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (typeof child === 'string') continue;
        if (child.tagName === tag.toUpperCase()) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }
}

/** Installs a fake `document` and `window` with the given element ids, and returns the registry. */
export function installFakeDom(ids = [], { reducedMotion = false } = {}) {
  const registry = new Map(ids.map((id) => [id, new FakeElement('div', id)]));
  globalThis.document = {
    getElementById: (id) => registry.get(id) ?? null,
    createElement: (tag) => new FakeElement(tag),
  };
  globalThis.window = { matchMedia: () => ({ matches: reducedMotion }) };
  globalThis.Option = class {
    constructor(label, value) {
      this.label = label;
      this.value = value;
    }
  };
  return registry;
}

export function removeFakeDom() {
  delete globalThis.document;
  delete globalThis.window;
  delete globalThis.Option;
}
