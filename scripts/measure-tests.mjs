#!/usr/bin/env node
// Writes test/kit/seconds.json, by which CI deals the test files out to its machines: how long each one took there, in the middle of the runs that are named.
// Usage: node scripts/measure-tests.mjs <run> [<run> …]   with the numbers of finished runs of CI, as in github.com/objectstack-ai/hoterp/actions/runs/<run>
// Of a browser test it is the time from the end of the file before it, so with the start of its app.
// Three runs or more, because one machine is up to twice as fast as another. A file that none of them ran keeps its number, and one that is gone loses it.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// The names in the table and in the logs begin at the root of the repository.
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const TABLE = 'test/kit/seconds.json';
const runs = process.argv.slice(2);
if (!runs.length || runs.some((run) => !/^\d+$/.test(run))) {
  console.error('Usage: node scripts/measure-tests.mjs <run> [<run> …]');
  process.exit(1);
}
const gh = (path, ...more) => execFileSync('gh', ['api', `repos/objectstack-ai/hoterp/actions/${path}`, ...more], { encoding: 'utf8', maxBuffer: 1 << 28 });

const took = new Map();
const note = (file, milliseconds) => took.set(file, [...(took.get(file) ?? []), milliseconds]);
for (const run of runs) {
  const jobs = JSON.parse(gh(`runs/${run}/jobs?per_page=100`)).jobs.filter(({ name, conclusion }) => /^(PostgreSQL tests|Browser tests|Tests) \(/.test(name) && conclusion === 'success');
  console.log(`${run}: ${jobs.length} parts that passed`);
  for (const { id } of jobs) {
    // eslint-disable-next-line no-control-regex
    const log = gh(`jobs/${id}/logs`).replace(/\x1b\[[0-9;]*m/g, '');
    for (const [, file, milliseconds] of log.matchAll(/ ✓ (test\/\S+\.(?:test|spec)\.ts) \(\d+ tests?[^)]*\) (\d+)ms/g)) note(file, Number(milliseconds));
    // Playwright names every test as it ends, one file after another, and the log has the moment before each line.
    let begun;
    const ended = new Map();
    for (const [, moment, file] of log.matchAll(/^(\S+Z) +(?:Running \d+ tests? using|(?:✓|-) +\d+ (test\/browser\/\S+?\.(?:test|spec)\.ts):)/gm)) {
      if (file) ended.set(file, Date.parse(moment));
      else begun = Date.parse(moment);
    }
    for (const [file, end] of ended) {
      note(file, end - begun);
      begun = end;
    }
  }
}
const middleOf = (all) => all.sort((a, b) => a - b)[Math.floor(all.length / 2)];
const before = existsSync(TABLE) ? JSON.parse(readFileSync(TABLE, 'utf8')) : {};
const seconds = { ...before, ...Object.fromEntries([...took].map(([file, all]) => [file, Math.max(1, Math.round(middleOf(all) / 1000))])) };
const files = Object.keys(seconds).filter(existsSync).sort();
writeFileSync(TABLE, JSON.stringify(Object.fromEntries(files.map((file) => [file, seconds[file]])), null, 2) + '\n');
console.log(`${files.length} files in ${TABLE}, ${took.size} of them measured now`);
