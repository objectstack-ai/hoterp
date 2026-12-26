import { devices, expect, test, type Locator, type Page } from '@playwright/test';
import { allowed, JOB } from '../equipment/jobs/bench';
import { PLAN, READING, readingMeters } from '../equipment/meters/bench';
import { runWorkshop } from '../equipment/workshop';
import { day } from '../fixtures/stock-company';
import { messagesGone } from './messages';
import { openAs } from './sign-in';

const MACHINE = 'erp_equipment';
let room: Awaited<ReturnType<typeof runWorkshop>>;
let meters: ReturnType<typeof readingMeters>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runWorkshop();
  meters = readingMeters(room);
});
test.afterAll(() => room?.close());

/** `SHOTS=folder` keeps pictures of the screens, for whoever looks at a change. */
const SHOTS = process.env.SHOTS;
const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
for (const [screen, use] of [['desktop', {}], ['phone', phone]] as const)
  test.describe(`on a ${screen}`, () => {
    test.use({ ...use, actionTimeout: 15_000 });
    const shot = async (page: Page, name: string) => {
      if (!SHOTS) return;
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${SHOTS}/${screen}-${name}.png` });
    };
    const goTo = (page: Page, path: string) => page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/${path}`);
    /** A machine of its own for each test, and its name. */
    const machine = async (name: string, values: Record<string, unknown> = { meter_unit: 'KMT' }) => {
      const code = `${name.slice(0, 4)}-${screen}`.toUpperCase();
      await room.create('maintenanceManager', MACHINE, { code, name: `${name}, ${screen}`, responsible: room.people.Dana, ...values });
      const [{ id }] = await room.rows(MACHINE, { code });
      return { id: id as string, name: `${name}, ${screen}` };
    };
    const read = async (id: string, value: number, read_on?: string) =>
      allowed(await room.press(MACHINE, 'erp_enter_maintenance_reading', id, 'technician', { value, ...(read_on ? { read_on } : {}) }));
    const planned = async (equipment: string, name: string, values: Record<string, unknown>) =>
      allowed(await room.call('maintenanceManager', 'POST', `/data/${PLAN}`, { equipment, name, ...values })).record.id as string;
    /** The picker shows ten records at a time, and in no order that a test could count on. */
    const find = (picker: Locator, name: string) => picker.getByPlaceholder('Search').fill(name);
    const row = async (object: string, id: string) => (await room.rows(object, { id }))[0];

    test('the owner of the installation deletes a reading and has no button that edits it', async ({ page }) => {
      const saw = await machine('Owned Saw');
      await read(saw.id, 100);
      const [{ id }] = await room.rows(READING, { equipment: saw.id });
      await openAs(page, room.app, room.app.owner, `${READING}/record/${id}`);
      const main = page.getByRole('main');
      await expect(main.getByText('Meter Shows').first()).toBeVisible();
      await main.getByRole('button', { name: /^More/ }).first().click();
      await expect(page.getByRole('menuitem', { name: 'Delete' })).toBeVisible();
      await shot(page, 'reading-of-owner');
      await expect(page.getByRole('menuitem', { name: /^Edit/ })).toHaveCount(0);
      await expect(page.getByRole('button', { name: /^Edit/, includeHidden: true })).toHaveCount(0);
    });

    test('a manager gives a machine its meter, and the driver enters what it shows', async ({ page, browser }) => {
      const van = await machine('Delivery Truck', {});
      await openAs(page, room.app, room.users.maintenanceManager, `${MACHINE}/record/${van.id}`);
      await expect(page.getByRole('button', { name: 'Enter Reading' })).toHaveCount(0); // it has no meter yet
      await goTo(page, `${MACHINE}/record/${van.id}/edit`);
      // A box for the code and not the picker of units: PLATFORM-GAP in src/objects/equipment.object.ts.
      const unit = page.getByRole('textbox', { name: /^Unit of the Meter/ });
      await unit.fill('km');
      await page.getByRole('button', { name: /^(Update|Save)/ }).last().click();
      await expect(page.getByText(/KMT|unit/i).first()).toBeVisible();
      await shot(page, 'unit-refused');
      await unit.fill('KMT');
      await shot(page, 'unit');
      await page.getByRole('button', { name: /^(Update|Save)/ }).last().click();
      await expect.poll(async () => (await row(MACHINE, van.id)).meter_unit).toBe('KMT');

      const driver = await browser.newPage(use);
      await openAs(driver, room.app, room.users.employee, `${MACHINE}/record/${van.id}`);
      await shot(driver, 'machine-before');
      await driver.getByRole('button', { name: 'Enter Reading' }).click();
      const dialog = driver.getByRole('dialog');
      await dialog.getByRole('spinbutton', { name: /^Meter Shows/ }).fill('10250.5');
      await shot(driver, 'enter-reading');
      await dialog.getByRole('button', { name: 'Save' }).click();
      await expect(driver.getByText(/10,?250\.5 is saved/).first()).toBeVisible();
      await expect.poll(async () => Number((await row(MACHINE, van.id)).meter_value)).toBe(10_250.5);
      await expect(driver.getByRole('main').getByText(/10,250\.5/).first()).toBeVisible();
      await shot(driver, 'machine-after');

      // A slip of the finger is refused with what is wrong, and the dialog keeps what was typed.
      await driver.getByRole('button', { name: 'Enter Reading' }).click();
      await dialog.getByRole('spinbutton', { name: /^Meter Shows/ }).fill('1026');
      await dialog.getByRole('button', { name: 'Save' }).click();
      await expect(driver.getByText(/10250\.5/).first()).toBeVisible();
      await shot(driver, 'reading-refused');
      expect(await room.rows(READING, { equipment: van.id })).toHaveLength(1);
      await driver.close();
    });

    test('a manager makes a plan by run, and its job is finished with what the meter shows', async ({ page, browser }) => {
      const van = await machine('Van');
      await read(van.id, 9_400);
      const name = `Oil of the van, ${screen}`;
      await openAs(page, room.app, room.users.maintenanceManager, `${PLAN}/new`);
      const form = page.getByRole('main');
      await form.getByRole('textbox', { name: /^Name/ }).fill(name);
      await form.getByRole('button', { name: 'Browse all records' }).first().click();
      await find(page.getByRole('dialog'), van.name);
      await page.getByRole('dialog').getByText(van.name).click();
      await form.getByRole('spinbutton', { name: /^Or Every Run Of/ }).fill('10000');
      await expect(form.getByRole('spinbutton', { name: /^First Due at the Run/ })).toBeVisible();
      await form.getByRole('spinbutton', { name: /^Make the Job at Less Run/ }).fill('500');
      await form.getByRole('spinbutton', { name: /^Or Every Run Of/ }).scrollIntoViewIfNeeded();
      await shot(page, 'plan-new');
      await page.getByRole('button', { name: /^(Create|Save)/ }).last().click();
      await expect.poll(async () => (await room.rows(PLAN, { name })).map(({ next_due_on, next_due_run }) => [next_due_on ?? null, Number(next_due_run)]), { timeout: 15_000 }).toEqual([[null, 19_400]]);
      const [{ id: plan }] = await room.rows(PLAN, { name });
      await goTo(page, `${PLAN}/record/${plan}`);
      await expect(page.getByRole('main').getByText(/19,400/).first()).toBeVisible();
      await shot(page, 'plan');

      const technician = await browser.newPage(use);
      await openAs(technician, room.app, room.users.technician, `${PLAN}/record/${plan}`);
      await technician.getByRole('button', { name: 'Make Job Now' }).click();
      await expect(technician).toHaveURL(/erp_maintenance_job\/record\//);
      const [{ id: job }] = await room.rows(JOB, { plan });
      await expect(technician.getByRole('main').getByText(/19,400/).first()).toBeVisible();
      await technician.getByRole('button', { name: 'Finish' }).first().click();
      const dialog = technician.getByRole('dialog');
      await messagesGone(technician);
      await dialog.getByRole('button', { name: 'Finish' }).click();
      await expect(technician.getByText('Enter what the meter shows, because the plan goes by it.').first()).toBeVisible();
      await dialog.getByRole('spinbutton', { name: /^Meter Shows/ }).fill('19000');
      await shot(technician, 'finish');
      await messagesGone(technician);
      await dialog.getByRole('button', { name: 'Finish' }).click();
      await expect.poll(async () => (await row(JOB, job)).status).toBe('done');
      expect(Number((await row(PLAN, plan)).next_due_run)).toBe(29_000);
      await shot(technician, 'job-done');
      await technician.close();

      // Typed wrong: the manager corrects it on the job.
      await goTo(page, `${JOB}/record/${job}`);
      await press(page, 'Correct Reading');
      await page.getByRole('dialog').getByRole('spinbutton').fill('9800');
      await shot(page, 'correct-reading');
      await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
      await expect.poll(async () => Number((await row(PLAN, plan)).next_due_run)).toBe(19_800);
    });

    test('after a new meter the plan says what it will show then', async ({ page }) => {
      const saw = await machine('Saw', { meter_unit: 'HUR' });
      await read(saw.id, 4_980, day(-1));
      const plan = await planned(saw.id, `Bearings, ${screen}`, { every_run: 500, first_due_run: 5_200 });
      await openAs(page, room.app, room.users.maintenanceManager, `${MACHINE}/record/${saw.id}`);
      await press(page, 'Replace Meter');
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByText(`Newest reading: 4980 (${day(-1)})`)).toBeVisible();
      await expect(dialog.getByText('Last Replacement')).toBeVisible();
      await expect(dialog.getByText(room.users.maintenanceManager.email.split('@')[0])).toHaveCount(0);
      await dialog.getByRole('spinbutton', { name: /^The Old Meter Shows/ }).fill('4985');
      await shot(page, 'replace-meter');
      await page.getByRole('dialog').getByRole('button', { name: 'Replace Meter' }).click();
      await expect.poll(async () => Number((await row(MACHINE, saw.id)).meter_value)).toBe(0);
      await goTo(page, `${MACHINE}/record/${saw.id}`);
      await expect(page.getByRole('main').getByText(/4,985/).first()).toBeVisible();
      await shot(page, 'machine-new-meter');
      // Once more, because the answer got lost: the dialog says who replaced it, and the same numbers are refused.
      await press(page, 'Replace Meter');
      await expect(dialog.getByText('Replaced By')).toBeVisible();
      await expect(dialog.getByText(room.users.maintenanceManager.email.split('@')[0]).first()).toBeVisible();
      await expect(dialog.getByRole('spinbutton', { name: /^The New Meter Shows/ })).toBeInViewport();
      await shot(page, 'replaced-before');
      await dialog.getByRole('spinbutton', { name: /^The Old Meter Shows/ }).fill('4985');
      await dialog.getByRole('button', { name: 'Replace Meter' }).click();
      await expect(page.getByText(/replaced the meter of .* with the same two numbers/).first()).toBeVisible();
      await shot(page, 'replaced-already');
      expect(await room.rows(READING, { equipment: saw.id })).toHaveLength(3);
      await goTo(page, `${PLAN}/record/${plan}`);
      await expect(page.getByRole('main').getByText('The Meter Then Shows').first()).toBeVisible();
      await expect(page.getByRole('main').getByText(/\b215\b/).first()).toBeVisible();
      await shot(page, 'plan-new-meter');
    });

    test('a number that nobody typed is not a reading of 0', async ({ page }) => {
      const lift = await machine('Fork Lift', {});
      const plan = await planned(lift.id, `Look at the chain, ${screen}`, { every: 30, every_unit: 'days', first_due_on: day(0) });
      allowed(await room.press(PLAN, 'erp_make_maintenance_job_now', plan, 'technician'));
      const [{ id: job }] = await room.rows(JOB, { plan });
      await openAs(page, room.app, room.users.technician, `${JOB}/record/${job}`);
      await page.getByRole('button', { name: 'Finish' }).first().click();
      await page.getByRole('dialog').getByRole('button', { name: 'Finish' }).click();
      await expect.poll(async () => (await row(JOB, job)).status).toBe('done');
    });

    test('a manager copies a plan to other machines, and the answer names who is left out', async ({ page }) => {
      const lifts = [];
      for (const name of ['One', 'Two', 'Tri']) lifts.push(await machine(`${name} Lift`));
      await read(lifts[0].id, 100);
      await read(lifts[1].id, 700);
      const plan = await planned(lifts[0].id, `Chain, ${screen}`, { every_run: 1_000 });
      await openAs(page, room.app, room.users.maintenanceManager, `${PLAN}/record/${plan}`);
      await press(page, 'Copy to Other Equipment');
      const dialog = page.getByRole('dialog');
      await shot(page, 'copy-empty');
      await dialog.getByRole('button', { name: 'Browse all records' }).first().click();
      const picker = page.getByRole('dialog', { name: 'Machines' });
      for (const { name } of lifts.slice(1)) {
        await find(picker, name);
        await picker.getByRole('row').filter({ hasText: name }).getByRole('checkbox').click();
      }
      await shot(page, 'copy-chosen');
      await picker.getByRole('button', { name: 'Confirm' }).click();
      await shot(page, 'copy-ready');
      await dialog.getByRole('button', { name: /^Copy/ }).click();
      // The third lift was never read, so nobody knows when the work is due on it.
      await expect(page.getByText(lifts[2].name).first()).toBeVisible();
      await shot(page, 'copy-answer');
      await expect.poll(async () => (await room.rows(PLAN, { name: `Chain, ${screen}` })).map(({ equipment, next_due_run }) => [equipment, Number(next_due_run)])).toEqual(
        expect.arrayContaining([[lifts[0].id, 1_100], [lifts[1].id, 1_700]]));
      expect(await room.rows(PLAN, { equipment: lifts[2].id })).toEqual([]);
    });

    test('the overview counts the meters that nobody reads', async ({ page }) => {
      const pump = await machine('Pump', { meter_unit: 'HUR' });
      await read(pump.id, 100, day(-30));
      await planned(pump.id, `Seals, ${screen}`, { every_run: 1_000 });
      await openAs(page, room.app, room.users.technician, 'dashboard/erp_maintenance_home');
      const tile = page.getByRole('main').getByRole('button').filter({ hasText: 'Meters Not Read for 30 Days' });
      await expect(tile).toContainText(/Days\s*[1-9]/);
      await shot(page, 'overview');
      await tile.click();
      const list = page.getByRole('dialog', { name: 'Meters Not Read for 30 Days' });
      await expect(list.getByText(pump.name)).toBeVisible();
      await shot(page, 'overview-meters');
    });

    /** A button of a record. The ones that there is no room for are in the menu with the three dots, and which these are is only known once the record is there. */
    const press = async (page: Page, name: string) => {
      const button = page.getByRole('button', { name, exact: true }).first();
      const more = (screen === 'phone' ? page : page.getByRole('main')).getByRole('button', { name: 'More actions' }).first();
      const item = page.getByRole('menuitem', { name, exact: true });
      await expect(async () => {
        // An open menu hides the buttons beside it, and one that was opened too early does not have this one.
        if (await page.getByRole('menu').isVisible()) await page.keyboard.press('Escape');
        await expect(button.or(more).first()).toBeVisible({ timeout: 1_000 });
        if (!(await button.isVisible())) await more.click({ timeout: 1_000 });
        await expect(button.or(item).first()).toBeVisible({ timeout: 1_000 });
      }).toPass();
      await button.or(item).first().click();
    };
  });
