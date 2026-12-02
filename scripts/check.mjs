#!/usr/bin/env node
/*
 * Quick health check, also run by GitHub Actions on every push:
 *  - JavaScript files have no syntax errors
 *  - questions.js loads, ids are unique, option values are unique
 *
 *   npm run check
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];

const jsFiles = ['assets/js', 'scripts'].flatMap(dir =>
  fs.readdirSync(path.join(ROOT, dir)).filter(f => /\.(m?js)$/.test(f)).map(f => path.join(dir, f)));
for (const f of jsFiles) {
  try { execFileSync(process.execPath, ['--check', path.join(ROOT, f)], { stdio: 'pipe' }); }
  catch (e) { problems.push(f + ': ' + e.stderr.toString().trim()); }
}

const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'assets/js/questions.js'), 'utf8'), sandbox);
const S = sandbox.window.SURVEY;
const ids = new Set();
const sections = new Set(S.sections.map(s => s.id));
for (const q of S.questions) {
  if (ids.has(q.id)) problems.push('Duplicate question id: ' + q.id);
  ids.add(q.id);
  if (!sections.has(q.section)) problems.push(q.id + ': unknown section "' + q.section + '"');
  const vals = (q.options || []).map(o => o[0]);
  if (new Set(vals).size !== vals.length) problems.push(q.id + ': duplicate option values');
  if (q.optionsFrom && !S.byId[q.optionsFrom]) problems.push(q.id + ': optionsFrom points to missing "' + q.optionsFrom + '"');
  if ((q.type === 'single' || q.type === 'multi') && !vals.length && !q.optionsFrom) problems.push(q.id + ': no options');
}

if (problems.length) {
  console.error('✖ ' + problems.length + ' problem(s):\n  ' + problems.join('\n  '));
  process.exit(1);
}
console.log('✔ ' + jsFiles.length + ' scripts OK, ' + S.questions.length + ' questions OK');
