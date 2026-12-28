// Before the upload: the documentation in out/ is that of a released version.
import { readFileSync } from 'node:fs';

const { version, released } = JSON.parse(readFileSync(new URL('../.collected/version.json', import.meta.url), 'utf8'));
if (!released) {
  console.error(`check-released: out/ describes what is being built, or v${version} has no tag yet. Run "pnpm build" once the tag is there.`);
  process.exit(1);
}
console.log(`check-released: the documentation of ${version}`);
