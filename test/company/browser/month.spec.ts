import { expect, test } from '@playwright/test';
import { appendFile } from 'node:fs/promises';
import { buildOnce } from '../company';
import { addsUp, STORY } from '../steps';
import { FIGURES } from '../figures';
import { CLOSING_DAYS } from './closing-days';
import { DESKS_DAYS } from './desks-days';
import { FIRST_DAYS } from './first-days';
import { FRAMES_DAYS } from './frames-days';
import { Office } from './office';
import { expectWorth, type StepsOnScreen } from './steps-in-common';
import { TRADE_DAYS } from './trade-days';

/**
 * One company, one month, on the screens: layer 4 of docs/company-test/design.md. What happens and what comes out is in docs/company-test/story.md. Each step is done by the menu, the list, the form and the button of whoever
 * does it, and each number is read from the page. ⛔ The numbers are never changed to what the program answers.
 */
const RUNS = { english: ['en', 'computer'], chinese: ['zh-Hans', 'phone'] } as const;
const ON_SCREEN: StepsOnScreen = { ...FIRST_DAYS, ...FRAMES_DAYS, ...DESKS_DAYS, ...TRADE_DAYS, ...CLOSING_DAYS };

test.describe.configure({ mode: 'serial' });

let office: Office;
let built: Awaited<ReturnType<typeof buildOnce>> | undefined;
/** The night says in its summary which step it was, and why. */
const tell = async (what: string, error?: { message?: string }) => {
  const { GITHUB_STEP_SUMMARY } = process.env;
  if (!GITHUB_STEP_SUMMARY) return;
  const why = (error?.message ?? '').replace(/\u001b\[\d+m/g, '').slice(0, 2000);
  await appendFile(GITHUB_STEP_SUMMARY, `### ${what}\n\n${why.split('\n').map((line) => `    ${line}`).join('\n')}\n\n`);
};
test.beforeAll(async ({ browser }, { project }) => {
  test.setTimeout(300_000);
  const [language, screen] = RUNS[project.name as keyof typeof RUNS];
  try {
    const artifact = process.env.BUILT_APP ?? (built = await buildOnce()).artifact;
    office = await Office.open(browser, artifact, language, screen);
  } catch (error) {
    // No test has begun, so `afterEach` does not run.
    await tell(`The office did not open (${project.name})`, error as Error);
    throw error;
  }
});
test.afterAll(async () => {
  await office?.month.company.close();
  await built?.remove();
});
test.afterEach(async ({}, { titlePath, project, status, expectedStatus, error }) => {
  if (status !== expectedStatus) await tell(`${titlePath.slice(1).join(', ')} (${project.name})`, error);
});

const from = process.env.FROM_DAY ?? '';
for (const [i, { date, steps }] of STORY.entries()) {
  if (date < from) continue;
  test.describe(date, () => {
    test('the day begins, and the night has made its plan', () => office.begin(date));
    for (const { id, what } of steps) {
      const { does, atTheComputer } = ON_SCREEN[id] ?? { does: () => Promise.reject(new Error(`Nobody has said how ${id} is done on the screens`)) };
      test(`${id}: ${what}${atTheComputer === true ? ', at the computer' : atTheComputer ? `, ${atTheComputer} at the computer` : ''}`, async () => {
        await does(office);
        await addsUp(office.month);
      });
    }
    test('the day ends, and everything adds up', async () => {
      await office.month.costsAreWorkedOut();
      await addsUp(office.month, { costsAreWorkedOut: true });
      // On the last day the last step has looked at every day of the month.
      if (FIGURES.worth[date]) await expectWorth(office, ...Object.keys(FIGURES.worth).filter((day) => day <= date));
      await office.end(office.words.language, STORY[i + 1]?.date);
    });
  });
}

test('no job has failed in the whole month', async () => {
  expect(await office.month.company.database.query(`select job_name, error from sys_job_run where status not in ('success', 'running')`)).toEqual([]);
});
