import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { build, ownSettings } from '../kit/app';

/** Kept from one run to the next, about a gigabyte for each version. CI keeps this folder too (.github/workflows/ci.yml). It may be deleted at any time. */
const KEPT = join(homedir(), '.cache/hoterp-published');
const ROOT = resolve(import.meta.dirname, '../..');

const run = async (doing: string, command: string, args: string[], cwd: string) => {
  try {
    return (await promisify(execFile)(command, args, { cwd, env: ownSettings(), maxBuffer: 1e8 })).stdout;
  } catch (error) {
    const { message, stdout = '', stderr = '' } = error as Error & { stdout?: string; stderr?: string };
    throw new Error(`${doing} failed: ${message}\n${stdout}${stderr}`);
  }
};

/** The highest version that was published: its tag. ⛔ One for a trial, such as v1.0.0-rc.1, is none. */
export const newestPublished = async () => {
  const tags = (await run('Reading the tags', 'git', ['tag', '--list', 'v*', '--sort=-version:refname'], ROOT)).split('\n');
  return tags.find((tag) => /^v\d+\.\d+\.\d+$/.test(tag)) ?? Promise.reject(new Error('There is no tag of a published version here. Fetch them: git fetch --tags'));
};

/** Its app as it was published, with the same jobs as in objectstack.config.ts here that look every three seconds. It stands beside its own objectstack.config.ts, because the build looks for src/logic there. */
const CONFIG = 'company-test.config.ts';
const configOf = (often: string[]) => `import { defineStack } from '@objectstack/spec';
import hoterp from './objectstack.config';

const OFTEN = ${JSON.stringify(often)};
const missing = OFTEN.filter((name) => !hoterp.jobs!.some((job) => job.name === name));
if (missing.length) throw new Error(\`This version has no such job: \${missing.join(', ')}. How the test tells what a published version cannot do yet: docs/company-test/design.md, *The update*.\`);
export default defineStack({
  ...hoterp,
  objects: hoterp.objects?.map(({ actions: _, ...object }) => object),
  jobs: hoterp.jobs!.map((job) => (OFTEN.includes(job.name) ? { ...job, schedule: { type: 'interval', intervalMs: 3_000 } } : job)),
} as typeof hoterp);
`;

/**
 * A published version, built from its own sources with its own lock file and its own command line, which also starts it. When it cannot be installed or built any more, that is thrown: the test then fails and is not
 * left out. What was built once is taken again.
 */
export const buildPublished = async (tag: string, often: string[]) => {
  const config = configOf(often);
  // Of the commit too: a tag of that name may have stood somewhere else before.
  const commit = await run(`Looking for ${tag}`, 'git', ['rev-parse', `${tag}^{commit}`], ROOT);
  const home = join(KEPT, `${tag}-${createHash('sha256').update(commit).update(config).digest('hex').slice(0, 8)}`);
  const built = { artifact: join(home, 'company-test.json'), cli: join(home, 'node_modules/.bin/objectstack') };
  if (existsSync(built.artifact)) return built;

  await mkdir(KEPT, { recursive: true });
  // Beside its place, and moved there when it is finished: a run that is stopped leaves nothing that looks finished, and two at once do not meet.
  const making = await mkdtemp(join(KEPT, 'making-'));
  try {
    const sources = join(making, 'sources.tar');
    await run(`Reading the sources of ${tag}`, 'git', ['archive', '--output', sources, tag], ROOT);
    await run(`Unpacking ${tag}`, 'tar', ['-xf', sources, '-C', making], making);
    await rm(sources);
    await run(`${tag}, which customers have, cannot be installed any more. \`pnpm install\``, 'pnpm', ['install', '--frozen-lockfile'], making);
    const cli = join(making, 'node_modules/.bin/objectstack');
    await run(`Writing the types of ${tag}`, cli, ['generate', 'types'], making);
    await writeFile(join(making, CONFIG), config);
    await build(join(making, CONFIG), join(making, 'company-test.json'), cli);
    await rename(making, home).catch((error) => {
      if (!existsSync(built.artifact)) throw error; // else another run was faster, and its build is as good
    });
  } finally {
    await rm(making, { recursive: true, force: true });
  }
  return built;
};
