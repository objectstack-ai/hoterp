import { devices, expect, test, type Page } from '@playwright/test';
import { extractText, getDocumentProxy } from 'unpdf';
import { runWorkshop } from '../equipment/workshop';
import { day } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { press } from './press';
import { openAs } from './sign-in';

const JOB = 'erp_maintenance_job';
type Position = 'erp_technician' | 'erp_maintenance_manager' | 'erp_stock_clerk';
let room: Awaited<ReturnType<typeof runWorkshop>>;
/** People with a position, as an administrator gives it: HotERP opens on what belongs to it. */
const people = {} as Record<Position, User & { id: string }>;
const jobs = {} as Record<'rattles' | 'horn' | 'planned' | 'done' | 'overhaul', { id: string; number: string }>;
let plan: string;
/** A machine that is not used any more. */
let resting: string;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runWorkshop('test/low/objectstack.config.ts'); // its hourly check comes every three seconds
  for (const position of ['erp_technician', 'erp_maintenance_manager', 'erp_stock_clerk'] as const) {
    const [user] = await room.app.users(1);
    const [{ id }] = await room.app.database.query<{ id: string }>(`select id from sys_user where email = '${user.email}'`);
    expect(await room.app.owner.call('POST', '/data/sys_user_position', { user_id: id, position })).toMatchObject({ ok: true });
    people[position] = Object.assign(user, { id });
  }
  const technician = people.erp_technician.id;
  const pressed = async (...what: Parameters<typeof room.press>) => {
    const answer = await room.press(...what);
    expect(answer.ok, answer.message).toBe(true);
    return answer.data;
  };
  const saved = async (values: Parameters<typeof room.job>[0]) => {
    const { id, job_number } = await room.job({ assigned_to: technician, ...values });
    return { id, number: job_number };
  };
  expect(await room.call('maintenanceManager', 'PATCH', `/data/erp_equipment/${room.idOf('SAW')}`, { place: 'Hall 2', warranty_until: day(90), supplier: room.idOf('MILL') })).toMatchObject({ ok: true });

  expect(await room.call('maintenanceManager', 'PATCH', `/data/erp_equipment/${room.idOf('VAN')}`, { place: 'Yard' })).toMatchObject({ ok: true });
  resting = (await room.create('maintenanceManager', 'erp_equipment', { code: 'OLD', name: 'Old Lathe', responsible: room.people.Dana, active: false })).id;

  // MJ-000001 to MJ-000005
  jobs.horn = await saved({ machine: 'LIFT', subject: 'Horn is silent', due_on: day(-2), planned_for: day(-2) });
  ({ id: plan } = await room.plan({ machine: 'LIFT', name: 'Yearly Inspection', every: [1, 'years'], first_due_on: day(5), technician, certificate_required: true, steps: ['Fork and carriage', 'Chain and mast'], parts: [['FILTER', 2]] }));
  await pressed('erp_maintenance_plan', 'erp_make_maintenance_job_now', plan, 'technician');
  const [planned] = await room.rows(JOB, { plan });
  jobs.planned = { id: planned.id, number: planned.job_number };
  await room.plan({ machine: 'SAW', name: 'Change the Blade', every: [2, 'months'], first_due_on: day(9) });
  await room.plan({ machine: 'LIFT', name: 'Battery', every: [3, 'months'], first_due_on: day(40) });
  const { id } = await pressed('erp_equipment', 'erp_report_maintenance_fault', room.idOf('SAW'), 'employee', { what: 'The blade guard rattles', stands_still: true });
  expect(await room.call('maintenanceManager', 'PATCH', `/data/${JOB}/${id}`, { assigned_to: technician })).toMatchObject({ ok: true });
  jobs.rattles = { id, number: (await room.rows(JOB, { id }))[0].job_number };
  jobs.done = await saved({ machine: 'LIFT', subject: 'Tyre is flat' });
  await pressed(JOB, 'erp_finish_maintenance', jobs.done.id, 'technician', { work_done: 'Changed the tyre', hours_worked: 1.5 });
  await pressed(JOB, 'erp_enter_maintenance_cost', jobs.done.id, 'maintenanceManager', { outside_cost: 120 });
  await room.receive('MAIN', [{ item: 'FILTER', quantity: 20 }]);
  const forJob = { maintenance_job: jobs.done.id, equipment: room.idOf('LIFT') };
  await room.issue('MAIN', [{ item: 'FILTER', quantity: 3 }], { reason: 'own_use', ...forJob });
  await room.receive('MAIN', [{ item: 'FILTER', quantity: 1 }], { reason: 'brought_back', ...forJob });
  jobs.overhaul = await saved({
    machine: 'VAN', subject: 'Overhaul', kind: 'maintenance', assigned_to: undefined, planned_for: day(1), parts: [['FILTER', 2], ['BELT', 1]],
    steps: Array.from({ length: 100 }, (_, at) => `Check number ${at + 1} of the overhaul, and tighten what is loose`),
  });
  await expect.poll(async () => (await room.rows(JOB, { id: jobs.horn.id }))[0].overdue, { timeout: 30_000 }).toBeTruthy();
});
test.afterAll(() => room?.close());
test.use({ actionTimeout: 10_000 });

/** `SHOTS=folder` keeps pictures of the screens, for whoever looks at a change. */
const SHOTS = process.env.SHOTS;
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
};
const goTo = (page: Page, path: string) => page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/${path}`);

const SCREENS = [['desktop', {}], ['phone', phoneOf('iPhone 13')]] as const;
/** What each number opens, by the name of the record. */
const TILES = () => [
  ['Machines Standing Still', ['Panel Saw']],
  ['Open Repairs', [jobs.rattles.number, jobs.horn.number]],
  ['Overdue Maintenance', [jobs.horn.number]],
] as const;

for (const [screen, use] of SCREENS) {
  const desktop = screen === 'desktop';
  test.describe(`on a ${screen}`, () => {
    test.use(use);

    test('every number of the overview opens the records it counted', async ({ page }) => {
      await openAs(page, room.app, people.erp_technician, 'dashboard/erp_maintenance_home');
      const tile = (title: string) => page.getByRole('main').getByRole('button').filter({ hasText: title });
      for (const [title, names] of TILES()) await expect(tile(title)).toContainText(new RegExp(`${title}\\s*${names.length}(?!\\d)`), { timeout: 20_000 }); // the first page of a new app takes its time
      await shot(page, `${screen}-overview`);
      for (const [title, names] of TILES()) {
        await tile(title).click();
        const list = page.getByRole('dialog', { name: title });
        await expect(list.getByText(`${names.length} record${names.length > 1 ? 's' : ''}`)).toBeVisible();
        for (const name of names) await expect(list.getByText(name, { exact: true })).toBeVisible();
        if (title === 'Open Repairs') await shot(page, `${screen}-overview-open-repairs`);
        await page.keyboard.press('Escape');
        await expect(list).toBeHidden();
      }
    });

    test('My Maintenance Jobs begins with the machine that stands still, under a heading that says so, and then what is overdue', async ({ page }) => {
      await openAs(page, room.app, people.erp_technician, `${JOB}/view/mine`);
      const listed = page.getByRole(desktop ? 'row' : 'button').filter({ hasText: /The blade guard rattles|Horn is silent|Yearly Inspection/ });
      await expect(listed).toHaveCount(3);
      for (const [at, subject] of ['The blade guard rattles', 'Horn is silent', 'Yearly Inspection'].entries()) await expect(listed.nth(at)).toContainText(subject);
      const words = (await page.getByRole('main').innerText()).replace(/\s+/g, ' ');
      expect(words).toMatch(/Machine Stands Still Yes 1 .*The blade guard rattles.*Machine Stands Still No 2 .*Horn is silent/);
      await shot(page, `${screen}-my-jobs`);
    });

    test('the page of a machine says that it stands still since when, the warranty, and what is not finished', async ({ page }) => {
      await openAs(page, room.app, people.erp_technician, `erp_equipment/record/${room.idOf('SAW')}`);
      const main = page.getByRole('main');
      await expect(main.getByText('This machine stands still')).toBeVisible();
      for (const text of ['Standing Still Since', 'Under Warranty Until', 'Mill', 'Hall 2']) await expect(main.getByText(text, { exact: true }).first()).toBeVisible();
      await expect(main.getByText('Unfinished Jobs')).toBeVisible();
      await expect(main.getByText('The blade guard rattles').first()).toBeVisible();
      await expect(page.getByRole('button', { name: 'Report a Fault' }).first()).toBeVisible();
      await shot(page, `${screen}-machine`);

      await goTo(page, `erp_equipment/record/${room.idOf('LIFT')}`);
      await expect(main.getByText('This machine runs')).toBeVisible();
      await expect(main.getByText('Horn is silent').first()).toBeVisible();
      await expect(main.getByText('Tyre is flat')).toHaveCount(0); // it is done
      await goTo(page, `erp_equipment/record/${resting}`);
      await expect(main.getByText('This machine is not active')).toBeVisible();
      await expect(main.getByText(/This machine (runs|stands still)/)).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Report a Fault' })).toHaveCount(0);
      await shot(page, `${screen}-machine-not-active`);
      await goTo(page, `erp_maintenance_plan/record/${plan}`);
      await expect(main.getByText('Unfinished Job', { exact: true })).toBeVisible();
      await expect(main.getByText(desktop ? 'Yearly Inspection' : jobs.planned.number).first()).toBeVisible();
      await shot(page, `${screen}-plan`);
    });

    test('the page of a machine names the supplier for who reads suppliers, and nothing in its place for everybody else', async ({ page }) => {
      const [employee] = await room.app.users(1);
      await openAs(page, room.app, employee, `erp_equipment/record/${room.idOf('SAW')}`);
      const main = page.getByRole('main');
      await expect(main.getByText('Under Warranty Until', { exact: true }).first()).toBeVisible();
      await expect(main.getByText('Hall 2', { exact: true }).first()).toBeVisible();
      await shot(page, `${screen}-machine-for-an-employee`);
      for (const text of ['Supplier', 'Mill', 'Restricted record']) await expect(main.getByText(text, { exact: true })).toHaveCount(0);
    });

    test('the lists of machines and jobs, and the page of a job, which begins with Start and Finish', async ({ page }) => {
      await openAs(page, room.app, people.erp_technician, 'erp_equipment');
      const main = page.getByRole('main');
      for (const machine of ['Panel Saw', 'Delivery Van', 'Forklift']) await expect(main.getByText(machine).first()).toBeVisible();
      await shot(page, `${screen}-machines`);
      await goTo(page, JOB);
      for (const { number } of Object.values(jobs)) await expect(main.getByText(number).first()).toBeVisible();
      await shot(page, `${screen}-jobs`);
      await goTo(page, `${JOB}/record/${jobs.planned.id}`);
      for (const button of ['Start', 'Finish']) await expect(page.getByRole('button', { name: button, exact: true }).first()).toBeVisible();
      await expect(main.getByText('Chain and mast').first()).toBeVisible();
      await shot(page, `${screen}-job`);
    });

    test('Coming Up lists the active plans, the earliest first, and the calendar shows the jobs by the day they are planned for', async ({ page }) => {
      await openAs(page, room.app, people.erp_maintenance_manager, 'erp_maintenance_plan/view/coming_up');
      const plans = page.getByRole(desktop ? 'row' : 'button').filter({ hasText: /Yearly Inspection|Change the Blade|Battery/ });
      await expect(plans).toHaveCount(3);
      for (const [at, name] of ['Yearly Inspection', 'Change the Blade', 'Battery'].entries()) await expect(plans.nth(at)).toContainText(name);
      await shot(page, `${screen}-coming-up`);
      await goTo(page, `${JOB}/view/calendar`);
      if (desktop) await expect(page.getByRole('main').getByText('Overhaul').first()).toBeVisible(); // of tomorrow
      else {
        // It opens on the month or on the day, and only the day has room for words on a phone.
        await page.getByRole('main').getByRole('combobox').filter({ hasText: /^(Day|Week|Month)$/ }).click();
        await page.getByRole('option', { name: 'Day', exact: true }).click();
      }
      await expect(page.getByRole('main').getByText('The blade guard rattles').first()).toBeVisible();
      await shot(page, `${screen}-calendar`);
    });

    test('the reports: work by machine, the cost for who sees it, and parts by job', async ({ page }) => {
      await openAs(page, room.app, people.erp_maintenance_manager, 'report/erp_maintenance_by_machine');
      const main = page.getByRole('main');
      await expect(main).toContainText(/Forklift[\s\S]*Repair[\s\S]*1\.50/);
      await shot(page, `${screen}-report-work`);
      await goTo(page, 'report/erp_maintenance_cost_by_machine');
      await expect(main).toContainText(/Forklift[\s\S]*120/);
      await shot(page, `${screen}-report-cost`);
      await goTo(page, 'report/erp_parts_taken_by_job');
      await expect(main).toContainText(new RegExp(`${jobs.done.number}[\\s\\S]*Forklift[\\s\\S]*Filter[\\s\\S]*3`));
      await shot(page, `${screen}-report-parts-taken`);
      await goTo(page, 'report/erp_parts_brought_back_by_job');
      await expect(main).toContainText(new RegExp(`${jobs.done.number}[\\s\\S]*Filter[\\s\\S]*1`));

      // Narrowed to a period: today has it, and the week before does not.
      const [from, to] = [main.locator('input[type="date"]').first(), main.locator('input[type="date"]').last()];
      for (const [name, row] of [['maintenance_by_machine', 'Forklift'], ['maintenance_cost_by_machine', 'Forklift'], ['parts_taken_by_job', jobs.done.number], ['parts_brought_back_by_job', jobs.done.number]]) {
        await goTo(page, `report/erp_${name}`);
        await expect(main).toContainText(row);
        for (const [first, last, shown] of [[day(-7), day(-2), false], [day(-1), day(1), true]] as const) {
          await from.fill(first);
          await to.fill(last);
          await expect(main.getByText(row).first(), `${name}, ${first} to ${last}`).toBeVisible({ visible: shown });
          await expect(main).not.toContainText(/error|cannot|went wrong/i);
          await shot(page, `${screen}-period-${name}-${shown}`);
        }
      }
    });

    test.describe('in Chinese', () => {
      test.use({ locale: 'zh-CN' });
      test('my jobs', async ({ page }) => {
        await openInChinese(page, people.erp_technician, `${JOB}/view/mine`);
        await expect(page.getByRole('main').getByText('设备停机').first()).toBeVisible({ timeout: 15_000 });
        await expect(page.getByRole('main').getByText('The blade guard rattles').first()).toBeVisible();
        await shot(page, `${screen}-zh-my-jobs`);
      });
      test('the screens of equipment', async ({ page }) => {
        test.setTimeout(120_000); // thirteen pages
        await openInChinese(page, people.erp_maintenance_manager, 'dashboard/erp_maintenance_home');
        const main = page.getByRole('main');
        for (const [path, texts] of [
          ['', ['设备概览', '停机中的设备', '未完成的维修', '逾期的维护']],
          [`erp_equipment/record/${room.idOf('SAW')}`, ['设备停机中', '未完成的工单']],
          [`erp_maintenance_plan/record/${plan}`, ['未完成的工单']],
          ['erp_equipment', ['Panel Saw']],
          [JOB, [jobs.horn.number]],
          [`${JOB}/record/${jobs.planned.id}`, ['步骤']],
          ['erp_maintenance_plan/view/coming_up', ['近期维护']],
          [`${JOB}/view/calendar`, ['日历']],
          ['report/erp_maintenance_by_machine', ['各设备的维护工作']],
          ['report/erp_maintenance_cost_by_machine', ['各设备的外协费用']],
          ['report/erp_parts_taken_by_job', ['各工单领用的备件']],
          ['report/erp_parts_brought_back_by_job', ['各工单退回的备件']],
          [`${JOB}/record/${jobs.overhaul.id}/page/erp_maintenance_job_sheet`, [`维护工单 ${jobs.overhaul.number}`, '步骤', '完成日期']],
        ] as const) {
          if (path) await goTo(page, path);
          for (const text of texts) await expect(main.getByText(text).filter({ visible: true }).first(), `${path} says ${text}`).toBeVisible({ timeout: 15_000 });
          await shot(page, `${screen}-zh-${path.replace(/record\/[^/]+/, 'record').replace(/\W+/g, '-') || 'overview'}`);
        }
      });
    });
  });
}

test('technicians and who plans maintenance begin at the overview, and the stock clerk at that of Stock', async ({ browser }) => {
  test.setTimeout(120_000);
  for (const [position, heading] of [['erp_technician', 'Equipment Overview'], ['erp_maintenance_manager', 'Equipment Overview'], ['erp_stock_clerk', 'Stock Overview']] as const) {
    const page = await browser.newPage();
    await openAs(page, room.app, people[position], '');
    await expect(page.getByRole('main').getByRole('heading', { name: heading })).toBeVisible({ timeout: 15_000 });
    await page.close();
  }
});

/** In columns and headings the platform's font sets figures of one width, and the PDF names those by the font's own codes instead of by the character. */
const FIGURES: Record<string, string> = Object.fromEntries([...[...'0123456789'].map((figure, at) => [String.fromCharCode(0xe071 + at), figure]), ['\ue093', ','], ['\ue094', '.'], ['\ue095', ':']]);
/** The text of each sheet that comes out of the printer. */
const paper = async (page: Page, name: string, { number }: { number: string }) => {
  const main = page.getByRole('main');
  // The job can arrive after its lines.
  await expect(main).toContainText(`Maintenance Job ${number}`, { timeout: 20_000 });
  await expect(main).toContainText('Machine code: ');
  // The names of the items arrive after the lines.
  await expect(main.getByRole('cell', { name: 'Loading' })).toHaveCount(0, { timeout: 20_000 });
  const file = await page.pdf({ ...(SHOTS ? { path: `${SHOTS}/${name}.pdf` } : {}), preferCSSPageSize: true });
  const { text } = await extractText(await getDocumentProxy(new Uint8Array(file)), { mergePages: false });
  return text.map((sheet) => sheet.replace(/[\ue000-\uf8ff]/g, (code) => FIGURES[code] ?? code).replace(/\s+/g, ' '));
};

test('the job sheet prints 100 steps, with the job and the headings on every page, and never the cost', async ({ page }) => {
  await openAs(page, room.app, people.erp_maintenance_manager, `${JOB}/record/${jobs.overhaul.id}`);
  await expect(page.getByText('Overhaul').first()).toBeVisible({ timeout: 20_000 });
  await press(page, 'Print Job Sheet');
  await expect(page).toHaveURL(/erp_maintenance_job_sheet$/);
  const main = page.getByRole('main');
  await expect(main).toContainText('Check number 100 of the overhaul');
  await expect(main).toContainText('Belt');
  const sheets = await paper(page, 'job-sheet-100-steps', jobs.overhaul);
  expect(sheets.length).toBeGreaterThan(3);
  for (const [at, sheet] of sheets.entries())
    for (const expected of [`Maintenance Job ${jobs.overhaul.number}`, 'What to Do or Check', 'Result', 'Note', `${at + 1} / ${sheets.length}`]) expect(sheet, `sheet ${at + 1}`).toContain(expected);
  const all = sheets.join(' ');
  expect([...all.matchAll(/Check number (\d+) of/g)].map(([, step]) => Number(step))).toEqual(Array.from({ length: 100 }, (_, at) => at + 1));
  for (const text of ['Delivery Van', 'Machine code: VAN, place: Yard', 'Overhaul', 'Parts', 'Filter', 'Belt', 'Done on: ____', 'Hours worked: ____', 'Signature: ____', 'Work done: ____']) expect(all).toContain(text);

  // Done: what was done instead of lines to write on, on one page, and nothing of the 120 that the firm charged, though who prints it may see that.
  await goTo(page, `${JOB}/record/${jobs.done.id}/page/erp_maintenance_job_sheet`);
  await expect(main).toContainText('Changed the tyre');
  const [sheet, ...more] = await paper(page, 'job-sheet-done', jobs.done);
  expect(more).toEqual([]);
  expect(sheet).toMatch(/Hours Worked.*1\.5/);
  expect(sheet).toContain('Machine code: LIFT');
  expect(sheet).not.toMatch(/____|120|cost|place|certificate|\$\{/i);

  await goTo(page, `${JOB}/record/${jobs.planned.id}/page/erp_maintenance_job_sheet`);
  await expect(main).toContainText('Chain and mast');
  expect(await paper(page, 'job-sheet-planned', jobs.planned)).toEqual([expect.stringContaining('A certificate is required.')]);
  expect(all).not.toContain('certificate');
});

/** As `openAs`, whose names of the fields are English. */
async function openInChinese(page: Page, { email, password }: User, path: string) {
  await page.goto(`${room.app.origin}/_console/`);
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(password);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/apps\//, { timeout: 30_000 });
  await expect(page.locator('input[type=password]')).toBeHidden();
  await goTo(page, path);
}

/** The size, touch and browser name of a phone. Its default browser is left out: a describe block cannot change it. */
function phoneOf(name: string) {
  const { defaultBrowserType: _, ...phone } = devices[name];
  return phone;
}
