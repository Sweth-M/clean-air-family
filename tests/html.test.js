import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('page declares language, viewport, title and a skip link', () => {
  assert.match(html, /<html lang="en">/);
  assert.match(html, /name="viewport"/);
  assert.match(html, /<title>[^<]+<\/title>/);
  assert.match(html, /class="skip-link" href="#main"/);
  assert.match(html, /<main id="main">/);
});

test('every visible form control has an associated label', () => {
  const controls = [...html.matchAll(/<(?:input|select)\b[^>]*>/g)].map((m) => m[0]);
  assert.ok(controls.length >= 10);
  for (const tag of controls) {
    const id = tag.match(/\bid="([^"]+)"/)?.[1];
    const wrapped = /type="checkbox"/.test(tag);
    if (wrapped) continue; // checkboxes sit inside their <label>
    assert.ok(id, `control without id: ${tag}`);
    assert.match(html, new RegExp(`<label[^>]*for="${id}"`), `no label for #${id}`);
  }
});

test('checkboxes are wrapped in labels and fieldsets have legends', () => {
  const checkboxes = [...html.matchAll(/<input[^>]*type="checkbox"[^>]*>/g)].length;
  const wrapped = [...html.matchAll(/<label class="check"><input[^>]*type="checkbox"/g)].length;
  assert.equal(checkboxes, wrapped);
  assert.equal([...html.matchAll(/<fieldset>/g)].length, [...html.matchAll(/<legend>/g)].length);
});

test('results and errors are announced to assistive technology', () => {
  assert.match(html, /id="results"[^>]*aria-live="polite"/);
  assert.match(html, /id="error-summary"[^>]*role="alert"/);
  assert.match(html, /id="lookup-status"[^>]*role="status"/);
});

test('CSP is strict: no inline script/style allowance, no remote scripts', () => {
  const csp = html.match(/Content-Security-Policy" content="([^"]+)"/)[1];
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /script-src 'self'/);
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval|\*/);
  assert.doesNotMatch(html, /<script(?![^>]*src=)/);
  assert.doesNotMatch(html, /\sstyle=|\sonclick=/);
});

test('source never uses innerHTML, eval or document.write', () => {
  const jsRoot = new URL('../js/', import.meta.url).pathname;
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (name.endsWith('.js')) files.push(p);
    }
  };
  walk(jsRoot);
  assert.ok(files.length >= 8, 'finds the browser modules, including subfolders');
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    assert.doesNotMatch(src, /innerHTML|outerHTML|insertAdjacentHTML|eval\(|new Function|document\.write/, f);
  }
});

test('repository stays far below the 10 MB limit', () => {
  const root = new URL('..', import.meta.url).pathname;
  let total = 0;
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      if (name === '.git' || name === 'node_modules') continue;
      const p = join(dir, name);
      const s = statSync(p);
      if (s.isDirectory()) walk(p);
      else total += s.size;
    }
  };
  walk(root);
  assert.ok(total < 1024 * 1024, `repo is ${total} bytes`);
});

test('README keeps every section reviewers expect and lists every source module', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  for (const heading of ['Chosen vertical and persona', 'How it works', 'Assumptions', 'Security and privacy', 'Accessibility', 'Efficiency', 'Testing', 'Project layout', 'Gen AI usage', 'Deploy', 'Data credit']) {
    assert.match(readme, new RegExp(`^## ${heading}`, 'm'), `README section: ${heading}`);
  }
  const listed = (dir) => readdirSync(new URL(`../${dir}/`, import.meta.url)).filter((n) => n.endsWith('.js'));
  for (const f of listed('js')) assert.ok(readme.includes(`js/${f}`), `README layout lists js/${f}`);
  for (const f of listed('js/engine')) assert.ok(readme.includes(`js/engine/${f}`), `README layout lists js/engine/${f}`);
  for (const f of listed('server')) assert.ok(readme.includes(`server/${f}`), `README layout lists server/${f}`);
});

test('page has a no-JavaScript fallback and print and forced-colors styles', async () => {
  const { readFile } = await import('node:fs/promises');
  const css = await readFile(new URL('../css/styles.css', import.meta.url), 'utf8');
  assert.match(html, /<noscript>[\s\S]*N95[\s\S]*<\/noscript>/);
  assert.match(css, /@media \(forced-colors: active\)/);
  assert.match(css, /@media print/);
  assert.match(css, /prefers-reduced-motion/);
});
