import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadCompany } from './company-data';
import { buildOnce } from './company';
import { openMonth, type Month } from './month';
import { addsUp, expectWorthThrough, STORY } from './steps';

/**
 * One company, one month: layer 1 of docs/company-test/design.md. What happens and what comes out is in docs/company-test/story.md, and each step here has its number there. ⛔ The numbers are never changed to what
 * the program answers.
 */
let built: Awaited<ReturnType<typeof buildOnce>>;
let month: Month;
/** The first step that failed. What comes after it cannot be done, and says no more than that. */
let failed: string | undefined;

const took: [what: string, seconds: number][] = [];
const timed = async (what: string, does: () => Promise<unknown>) => {
  const since = performance.now();
  await does();
  took.push([what, (performance.now() - since) / 1000]);
};
/** A test that everything after it needs. */
const step = (name: string, does: () => Promise<unknown>) =>
  it(name, async () => {
    if (failed) {
      const short = new Error(`Not done, because this failed before: ${failed}`);
      short.stack = short.message;
      throw short;
    }
    try {
      await does();
    } catch (error) {
      failed = name;
      throw error;
    }
  });

beforeAll(async () => {
  await timed('build', async () => (built = await buildOnce()));
  month = await openMonth();
});
afterAll(async () => {
  const minutes = (seconds: number) => `${(seconds / 60).toFixed(1)} min`;
  const of = (kind: string) => took.filter(([what]) => what.startsWith(kind)).reduce((all, [, seconds]) => all + seconds, 0);
  console.log(`The month took: build ${minutes(of('build'))}, company ${minutes(of('company'))}, ${STORY.length} starts ${minutes(of('start'))}, plans of the night ${minutes(of('night'))}, steps ${minutes(of('step'))}, ends of days ${minutes(of('end'))}`);
  await month?.company.close();
  await built?.remove();
});

describe.each(STORY)('$date', ({ date, steps }) => {
  step('the day begins, and the night has made its plan', async () => {
    await timed('start', () => month.begin(built.artifact, `${date}T09:00:00Z`));
    if (date === STORY[0].date) await timed('company', () => loadCompany(month));
    await timed('night', () => month.planOfTheNight());
  });
  for (const { id, what, does } of steps)
    step(`${id}: ${what}`, async () => {
      await timed('step', () => does(month));
      await addsUp(month);
    });
  step('what the goods are worth, on this day and all before', () =>
    timed('end', async () => {
      await month.costsAreWorkedOut();
      await expectWorthThrough(month, date);
      await addsUp(month, { costsAreWorkedOut: true });
    }));
});

it('no job has failed in the whole month', async () => {
  if (failed) expect.fail(`Not looked at, because this failed before: ${failed}`);
  expect(await month.company.database.query(`select job_name, error from sys_job_run where status not in ('success', 'running')`)).toEqual([]);
  await month.company.stop();
});
