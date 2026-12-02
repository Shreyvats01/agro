#!/usr/bin/env node
/*
 * One-time setup. Creates the files that can't be shipped directly:
 *  - .env                        (from .env.example — then fill in your keys)
 *  - .github/workflows/ci.yml    (GitHub Actions check, from scripts/templates/ci.yml)
 * Existing files are never overwritten.
 *
 *   npm run setup
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const jobs = [
  ['.env.example', '.env'],
  ['scripts/templates/ci.yml', '.github/workflows/ci.yml']
];
for (const [from, to] of jobs) {
  const dest = path.join(ROOT, to);
  if (fs.existsSync(dest)) { console.log('• ' + to + ' already exists, left unchanged'); continue; }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(path.join(ROOT, from), dest);
  console.log('✔ Created ' + to);
}
console.log('\nNext: open .env and paste your Supabase URL and anon key, then run  npm run dev\n');
