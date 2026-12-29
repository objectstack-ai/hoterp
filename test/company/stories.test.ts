import { appendFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { AnyStep } from '../oracle/story';
import { buildOnce } from './company';
import { POSTS, storyOf } from './story-steps';
import { tell, WentApart, type Count } from './story-telling';

// Random stories of a whole company on the app that is built, held against the second calculation (docs/company-test/design.md, *3. Random*).
//
//   pnpm test:company:stories                          the seeds that ever failed (failed-seeds.json) and 20 new ones
//   STORIES=1 FROM_SEED=77 pnpm test:company:stories   only this one
//   STORIES_PART=2/5                                   of all of them the second fifth, for one of five machines; each has to be given the same FROM_SEED
//
// A story also goes by the day on which it is told: terms count from the end of a month. ⚠ So one that failed on the last day of a month need not fail on another day.
// ⚠ A seed also tells another story when the teller in `test/oracle`, a switch in `story-steps.ts` or an answer of the second calculation changes. Then it may not reach what it once found: seed 40 no longer reaches the two bills of #799, point 2.

/** Stories that went apart, and the one that is told now: .github/workflows/nightly.yml keeps them with its run. */
const KEPT = 'test-results/company-stories';
const { STORIES, FROM_SEED, STORIES_PART, GITHUB_STEP_SUMMARY } = process.env;

const numberFrom = (name: string, text: string) => {
  if (!/^\d+$/.test(text)) throw new Error(`${name} is ${text}, and has to be a whole number`);
  return Number(text);
};
const first = FROM_SEED ? numberFrom('FROM_SEED', FROM_SEED) : Math.floor(Date.now() / 1000);
const count = STORIES ? numberFrom('STORIES', STORIES) : 20;
const failedBefore: number[] = FROM_SEED && !STORIES_PART ? [] : JSON.parse(await readFile(join(import.meta.dirname, 'failed-seeds.json'), 'utf8'));
const all = [...new Set([...failedBefore, ...Array.from({ length: count }, (_, i) => first + i)])];
const [part, parts] = STORIES_PART ? STORIES_PART.split('/').map((one) => numberFrom('STORIES_PART', one)) : [1, 1];
if (!(part >= 1 && part <= parts)) throw new Error(`STORIES_PART is ${STORIES_PART}, and has to be like 2/5`);
const seeds = all.filter((_, i) => i % parts === part - 1);

const inLines = (steps: AnyStep[]) => steps.map((step, i) => `${i} ${JSON.stringify(step)}`).join('\n');
const total: Count = {};
let app: Awaited<ReturnType<typeof buildOnce>>;
beforeAll(async () => {
  app = await buildOnce('test/company/stories.config.ts');
  await mkdir(KEPT, { recursive: true });
});
afterAll(async () => {
  await app?.remove();
  const kinds = Object.entries(total).sort(([a], [b]) => (a < b ? -1 : 1)).map(([kind, { accepted, refused }]) => `${kind}: ${accepted} + ${refused}`);
  if (kinds.length) console.log(`Steps that both accepted, and that both refused:\n${kinds.join('\n')}`);
});

/** Tells a story that went apart once more, with a look at everything after each step since the last look, and answers where it first is not the same. */
const shortest = async (steps: AnyStep[], today: string, { at, since }: WentApart) => {
  try {
    await tell(app.artifact, today, steps.slice(0, at + 1), { lookFrom: since });
  } catch (error) {
    if (error instanceof WentApart) return error;
    throw error;
  }
  return undefined;
};

it.each(seeds)('seed %i', async (seed) => {
  // A story is of one day.
  const left = 86_400_000 - (Date.now() % 86_400_000);
  if (left < 20 * 60_000) {
    console.log(`Seed ${seed} waits ${Math.ceil(left / 60_000)} minutes for the next day in UTC`);
    await new Promise((done) => setTimeout(done, left + 1000));
  }
  const today = new Date().toISOString().slice(0, 10);
  const steps = storyOf(seed, today);
  const file = join(KEPT, `${seed}.txt`);
  const title = `Seed ${seed}, told on ${today}`;
  // It is there also when the run is stopped in the middle of the story.
  await writeFile(file, `${title}, was not told to its end\n\n${inLines(steps)}\n`);
  try {
    const counted = await tell(app.artifact, today, steps);
    for (const [kind, { accepted, refused }] of Object.entries(counted)) {
      const sum = (total[kind] ??= { accepted: 0, refused: 0 });
      sum.accepted += accepted;
      sum.refused += refused;
    }
    // One in which nearly everything is refused proves nothing.
    const posted = Object.entries(counted).filter(([kind]) => POSTS.has(kind)).reduce((sum, [, { accepted }]) => sum + accepted, 0);
    expect(posted, 'postings that were accepted').toBeGreaterThan(50);
    await rm(file, { force: true });
  } catch (error) {
    const again = error instanceof WentApart ? await shortest(steps, today, error).catch((other: Error) => other) : undefined;
    const found = again instanceof WentApart ? again : error instanceof WentApart ? error : undefined;
    const beginning = steps.slice(0, found ? found.at + 1 : steps.length);
    const how = again instanceof WentApart ? `The first ${beginning.length} steps are the shortest beginning that still fails.`
      : again instanceof Error ? `Telling it again ended with another error: ${again.message}`
        : error instanceof WentApart ? `⚠ Its first ${beginning.length} steps did not fail when they were told again.` : 'It did not end at a step.';
    const why = found ?? (error as Error);
    const differs = why.cause as { actual?: unknown; expected?: unknown } | undefined;
    const both = differs && 'actual' in differs ? `\n\nThe app:\n${JSON.stringify(differs.actual, null, 1)}\n\nThe second calculation:\n${JSON.stringify(differs.expected, null, 1)}` : '';
    const byHand = `STORIES=1 FROM_SEED=${seed} pnpm test:company:stories`;
    await writeFile(file, `${title}\n${how}\n${byHand}\n\n${why.message}${both}\n\n${inLines(beginning)}\n`);
    if (GITHUB_STEP_SUMMARY) await appendFile(GITHUB_STEP_SUMMARY, `### ${title}, went apart\n\n${how} They are in \`${seed}.txt\` of the artifact.\n\n    ${byHand}\n\n${why.message.slice(0, 2000).split('\n').map((line) => `    ${line}`).join('\n')}\n\n`);
    console.error(`${title}\n${how}\n${byHand}\n${inLines(beginning)}`);
    throw new Error(`${title}: ${why.message}`, { cause: why.cause });
  }
});
