// A page that was renamed after the release still has its old address in out/. A line of _redirects that leads to its new one waits for the release.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const file = new URL('../out/_redirects', import.meta.url);
const waits = (line) => {
  const target = line.split(/\s+/)[1];
  if (line.startsWith('#') || !target?.startsWith('/') || target.includes(':')) return false;
  return !existsSync(new URL(`../out${target.split('#')[0].replace(/\/$/, '')}.html`, import.meta.url));
};
const lines = readFileSync(file, 'utf8').split('\n');
writeFileSync(file, lines.filter((line) => !waits(line)).join('\n'));
for (const line of lines.filter(waits)) console.log(`redirects: waits for the release: ${line}`);
