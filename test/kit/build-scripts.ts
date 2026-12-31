import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

const ROOT = resolve(import.meta.dirname, '../..');
const CLI = join(ROOT, 'node_modules/.bin/objectstack');
const KEPT = join(ROOT, 'node_modules/.cache/hoterp-scripts');
const TYPES = join(ROOT, 'src/types/objectstack.d.ts');

/**
 * What the build makes of the functions that hooks, actions and jobs name as their `handler`: the `body` of each, by its name. And of the pages of the manual,
 * which it reads from `src/docs`.
 */
export type Scripts = Record<'hooks' | 'actions' | 'jobs', Record<string, unknown>> & { docs: unknown[] };

/** Of everything the build reads, and of this file, which says what is kept of it. The types of the objects are not part of it: they only check. */
const version = () => {
  const inFolder = (folder: string, recursive: boolean) => readdirSync(join(ROOT, folder), { recursive, withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.parentPath.endsWith(join('src', 'types'))).map(({ parentPath, name }) => join(parentPath, name));
  const hash = createHash('sha256');
  for (const file of [...inFolder('src', true), ...inFolder('.', false).filter((file) => /\.(ts|json|yaml)$/.test(file))].sort()) hash.update(file).update(readFileSync(file));
  hash.update(readFileSync(join(ROOT, 'test/kit/build-scripts.ts')));
  return hash.digest('hex').slice(0, 16);
};

const build = async () => {
  const file = join(KEPT, `${version()}.json`);
  // Every build checks our functions against the types of our objects, also that of a test with a configuration of its own. Git does not keep them.
  if (!existsSync(file) || !existsSync(TYPES)) await promisify(execFile)(CLI, ['generate', 'types'], { cwd: ROOT, maxBuffer: 1e8 });
  if (!existsSync(file)) {
    const directory = await mkdtemp(join(tmpdir(), 'hoterp-build-'));
    try {
      const artifact = join(directory, 'objectstack.json');
      await promisify(execFile)(CLI, ['build', '--output', artifact], { cwd: ROOT, maxBuffer: 1e8 }).catch((error) => {
        throw new Error(`The build failed:\n${error.stdout}${error.stderr}`);
      });
      const built = JSON.parse(await readFile(artifact, 'utf8'));
      const bodies = (kind: string) => Object.fromEntries((built[kind] as { name: string; body?: unknown }[]).filter(({ body }) => body).map(({ name, body }) => [name, body]));
      const scripts: Scripts = { hooks: bodies('hooks'), actions: bodies('actions'), jobs: bodies('jobs'), docs: built.docs };
      // Two test runs at once each move a whole file here.
      await mkdir(KEPT, { recursive: true });
      const whole = join(KEPT, `${process.pid}.part`);
      await writeFile(whole, JSON.stringify(scripts));
      await rename(whole, file);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
  process.env.HOTERP_SCRIPTS = file;
};

/**
 * Before the tests, once: builds the app and keeps what they need of it, for as long as nothing in `src` changes. Vitest and Playwright call this (`globalSetup`),
 * and their workers find the file by `HOTERP_SCRIPTS` (scripts.ts).
 */
export default async (vitest?: { onTestsRerun?: (again: () => Promise<void>) => void }) => {
  await build();
  vitest?.onTestsRerun?.(build);
};
