/**
 * Dependency-free quality gate: every JavaScript file must parse, and no file may contain
 * tabs, trailing whitespace, debugger statements, console.log in browser code, or innerHTML.
 * Run with `npm run check` (also run in CI).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SKIP = new Set(['node_modules', '.git', 'docs']);

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    if (SKIP.has(name)) return [];
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

const problems = [];
for (const file of walk(ROOT)) {
  const rel = file.slice(ROOT.length);
  const ext = extname(file);
  if (!['.js', '.css', '.html', '.json', '.md', '.yml'].includes(ext)) continue;
  const text = readFileSync(file, 'utf8');
  text.split('\n').forEach((line, i) => {
    if (line.includes('\t')) problems.push(`${rel}:${i + 1} tab character`);
    if (/[ \t]+$/.test(line)) problems.push(`${rel}:${i + 1} trailing whitespace`);
  });
  if (ext !== '.js') continue;
  const syntax = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (syntax.status !== 0) problems.push(`${rel} does not parse: ${syntax.stderr.split('\n')[0]}`);
  if (rel === 'scripts/check.js') continue; // this file names the patterns it forbids
  if (/\bdebugger\b/.test(text)) problems.push(`${rel} contains a debugger statement`);
  if (rel.startsWith('js/') && /console\.log/.test(text)) problems.push(`${rel} logs to the console`);
  if (rel.startsWith('js/') && /\.innerHTML\b/.test(text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''))) problems.push(`${rel} uses innerHTML`);
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log('check: all files OK');
