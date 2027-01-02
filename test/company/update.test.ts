import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadCompany } from './company-data';
import { buildOnce, type Built } from './company';
import { HAS_ROWS, keepRows, whatTheUpdateChanged, type Kept } from './kept';
import { openMonth, type Month } from './month';
import { OFTEN } from './often';
import { asTold, jobsOf } from './old-version';
import { enterOutsideLines, OUTSIDE_LINES, outsideLines, takeOutsideLinesAway } from './outside-lines';
import { buildPublished, newestPublished } from './published';
import { addsUp, expectWorthThrough, STORY, type StoryDay } from './steps';

/**
 * The month of month.test.ts, begun on the version that customers have and finished on this one: layer 2 of docs/company-test/design.md. The steps and their numbers are the same. ⛔ None is changed to what the program
 * answers.
 */
const LAST_BEFORE = 'CT-28';
const updateOn = STORY.findIndex(({ steps }) => steps.some(({ id }) => id === LAST_BEFORE));
const [theDay, cut] = [STORY[updateOn], STORY[updateOn].steps.findIndex(({ id }) => id === LAST_BEFORE) + 1];
const BEFORE: StoryDay[] = [...STORY.slice(0, updateOn), { ...theDay, steps: theDay.steps.slice(0, cut) }];
const REST_OF_THE_DAY = theDay.steps.slice(cut);
const AFTER = STORY.slice(updateOn + 1);

const tag = await newestPublished();
let published: Built;
let built: Awaited<ReturnType<typeof buildOnce>>;
let month: Month;
/** The month on the published version. */
let before: Month;
let kept: Kept;
/** The first step that failed. What comes after it cannot be done, and says no more than that. */
let failed: string | undefined;

const took: string[] = [];
const timed = async (what: string, does: () => Promise<unknown>) => {
  const since = performance.now();
  await does();
  took.push(`${what} ${((performance.now() - since) / 60_000).toFixed(1)} min`);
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
/** The steps on one version, each with what holds after it. */
const tell = (steps: StoryDay['steps'], on: () => Month) => {
  for (const { id, what, does } of steps)
    step(`${id}: ${what}`, async () => {
      await does(on());
      await addsUp(on());
    });
};
const endOfTheDay = (date: string, on: () => Month) =>
  step('what the goods are worth, on this day and all before', async () => {
    await on().costsAreWorkedOut();
    await expectWorthThrough(on(), date);
    await addsUp(on(), { costsAreWorkedOut: true });
  });
const noJobHasFailed = async () => expect(await month.company.database.query(`select job_name, error from sys_job_run where status not in ('success', 'running')`)).toEqual([]);

const since = performance.now();
beforeAll(async () => {
  await timed(`${tag} built`, async () => (published = await buildPublished(tag, jobsOf(tag, OFTEN))));
  await timed('this version built', async () => (built = await buildOnce()));
  month = await openMonth();
  // The same company as an object of its own: `addsUp` remembers by it what was posted, and begins anew after the update. What the update itself changed, `kept` says.
  before = asTold(Object.assign(Object.create(month) as Month, { company: { ...month.company } }), tag);
});
afterAll(async () => {
  console.log(`The update took ${((performance.now() - since) / 60_000).toFixed(1)} min: ${took.join(', ')}`);
  await month?.company.close();
  await built?.remove();
});

describe(`on ${tag}, which is published`, () => {
  describe.each(BEFORE)('$date', ({ date, steps }) => {
    step('the day begins, and the night has made its plan', async () => {
      await month.begin(published, `${date}T09:00:00Z`);
      if (date === STORY[0].date) await loadCompany(before);
      await before.planOfTheNight();
    });
    tell(steps, () => before);
    if (date !== theDay.date) endOfTheDay(date, () => before);
  });
});

describe('the update', () => {
  step('beside the story there are lines of outside work that differ in item and unit', async () => {
    await enterOutsideLines(before);
    await addsUp(before);
  });
  step('everything is read and kept', async () => {
    await before.costsAreWorkedOut();
    await noJobHasFailed();
    const moment = month.day.now();
    await month.company.stop();
    kept = await keepRows(month.company.database);
    expect(HAS_ROWS.filter((table) => !kept.get(table)?.size), 'tables without a row to compare').toEqual([]);

    await timed('the first start of this version', () => month.begin(built.artifact, new Date(moment.getTime() + 3_600_000).toISOString()));
  });
  step('its jobs run twice, and what was there is as it was', async () => {
    const start = month.day.now().toISOString();
    // One that has begun by now may have begun before everything was up.
    await month.soon('each job ran twice', async () => {
      const runs = await month.company.database.query<{ job_name: string }>(`select job_name from sys_job_run where status = 'success' and started_at >= '${start}' group by job_name having count(*) >= 2`);
      expect(OFTEN.filter((job) => !runs.some(({ job_name }) => job_name === job))).toEqual([]);
    });
    // Its jobs go on meanwhile. So the rows are read until no run of the costing job is in the middle of its work, as none was before the update, when the server had ended.
    const now = await month.soon('no run of the costing job is at work', async () => {
      const rows = await keepRows(month.company.database);
      expect([...rows.get('erp_job_turn')!.values()].filter(({ holder }) => holder)).toEqual([]);
      return rows;
    });
    expect(whatTheUpdateChanged(kept, now), 'what the update changed. What this version adds or fills in on purpose goes on a list in test/company/kept.ts, with its reason').toEqual([]);
    await addsUp(month, { costsAreWorkedOut: true });
  });
  step('each line of outside work is marked, and has its own item and unit', async () => {
    expect(await outsideLines(month)).toEqual(OUTSIDE_LINES);
    await takeOutsideLinesAway(month);
    await addsUp(month);
  });
});

describe('on this version', () => {
  describe(`${theDay.date}, after the update`, () => {
    tell(REST_OF_THE_DAY, () => month);
    endOfTheDay(theDay.date, () => month);
  });
  describe.each(AFTER)('$date', ({ date, steps }) => {
    step('the day begins, and the night has made its plan', async () => {
      await month.begin(built.artifact, `${date}T09:00:00Z`);
      await month.planOfTheNight();
    });
    tell(steps, () => month);
    endOfTheDay(date, () => month);
  });
  step('no job has failed in the whole month', async () => {
    await noJobHasFailed();
    await month.company.stop();
  });
});
