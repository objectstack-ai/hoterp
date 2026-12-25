import { devices, expect, test, type Page } from '@playwright/test';
import { runWorkshop } from '../equipment/workshop';
import { openForm } from './line-grid';
import { openAs } from './sign-in';

let room: Awaited<ReturnType<typeof runWorkshop>>;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runWorkshop('objectstack.config.ts');
});
test.afterAll(() => room?.close());

const JOB = 'erp_maintenance_job';
const PICTURE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const iPhone = (({ defaultBrowserType: _, ...phone }) => phone)(devices['iPhone 13']); // a describe block cannot change the browser

for (const [screen, use, isMobile, machine] of [['a desktop', {}, false, 'VAN'], ['a phone', iPhone, true, 'SAW']] as const) {
  test.describe(`on ${screen}`, () => {
    test.use(use);

    const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).first();
    const dialog = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true }).or(page.getByRole('alertdialog', { name, exact: true }));
    const openJob = (page: Page, by: keyof typeof room.users, id: string) => openAs(page, room.app, room.users[by], `${JOB}/record/${id}`);
    const jobOf = async (id: string) => (await room.rows(JOB, { id }))[0];

    test('an employee reports a fault with a picture, and is told of the repairs that are not finished', async ({ page }) => {
      await openAs(page, room.app, room.users.employee, `erp_equipment/record/${room.idOf(machine)}`);
      const report = dialog(page, 'Report a Fault');
      await button(page, 'Report a Fault').click();
      await report.getByRole('textbox', { name: 'What Is Wrong' }).fill('It rattles');
      await report.locator('input[type=file]').setInputFiles({ name: 'rattle.png', mimeType: 'image/png', buffer: PICTURE });
      await expect(report.getByRole('button', { name: 'Remove' }).or(report.getByRole('img')).first()).toBeVisible();
      await report.getByRole('checkbox', { name: 'The Machine Stands Still' }).click();
      await report.getByRole('button', { name: 'Report', exact: true }).click();
      await expect(page.getByText(/^MJ-\d+ is reported to .+\.$/)).toBeVisible();
      const [repair] = await room.rows(JOB, { equipment: room.idOf(machine) });
      expect(repair).toMatchObject({ subject: 'It rattles', status: 'open', picture: expect.any(String) });
      expect((await room.rows('erp_equipment', { id: room.idOf(machine) }))[0].standing_still_since).not.toBeNull();

      await button(page, 'Report a Fault').click();
      await report.getByRole('textbox', { name: 'What Is Wrong' }).fill('It smokes');
      await report.getByRole('button', { name: 'Report', exact: true }).click();
      await expect(page.getByText(`These repairs of the machine are not finished yet: ${repair.job_number}.`)).toBeVisible();
    });

    test('a technician starts a job, answers its steps and finishes it', async ({ page }) => {
      const { id, job_number } = await room.job({ machine, kind: 'maintenance', subject: 'Service', steps: ['Grease the mast', 'Check the chain'] });
      await openJob(page, 'technician', id);
      await button(page, 'Start').click();
      await dialog(page, 'Start').getByRole('button', { name: 'Start' }).click();
      await expect(page.getByText(`${job_number} is in progress.`)).toBeVisible();

      const finish = dialog(page, 'Finish');
      await button(page, 'Finish').click();
      await finish.getByRole('button', { name: 'Finish' }).click();
      await expect(finish.getByText('Enter a result for 1. Grease the mast, 2. Check the chain.')).toBeVisible();
      // On a phone the message lies over *Cancel* and over the mouse, which was left on *Finish*, and it stays for as long as the mouse is on it.
      await page.mouse.move(0, 0);
      await finish.getByRole('button', { name: 'Cancel' }).click();

      const form = await openForm(page, { isMobile });
      const steps = form.getByRole('row').filter({ has: page.getByRole('combobox', { name: 'Result' }) });
      for (const [row, result] of ['OK', 'Not OK'].entries()) {
        await steps.nth(row).getByRole('combobox', { name: 'Result' }).click();
        await page.getByRole('option', { name: result, exact: true }).click();
      }
      await steps.nth(1).getByRole('textbox', { name: 'Note' }).fill('It is worn');
      await form.getByRole('button', { name: 'Update' }).click();
      await expect(form).toBeHidden();

      await button(page, 'Finish').click();
      await finish.getByRole('spinbutton', { name: 'Hours Worked' }).fill('1.5');
      await finish.getByRole('button', { name: 'Finish' }).click();
      await expect(page.getByText(new RegExp(`^${job_number} is done\\. MJ-\\d+ is a new repair for the steps that are not OK\\.$`))).toBeVisible();
      expect(await jobOf(id)).toMatchObject({ status: 'done', hours_worked: expect.anything() });
      expect(await room.rows(JOB, { found_by: id })).toHaveLength(1);
    });

    test('a manager cancels a job, reopens it and enters what it cost', async ({ page }) => {
      const { id, job_number } = await room.job({ machine });
      await openJob(page, 'maintenanceManager', id);
      const press = async (name: string) => {
        // The buttons that there is no room for are in the menu with the three dots. An entry of the menu at the side has one too.
        if (!(await button(page, name).isVisible())) {
          await (isMobile ? page : page.getByRole('main')).getByRole('button', { name: 'More actions' }).first().click();
          await page.getByRole('menuitem', { name, exact: true }).click();
        } else await button(page, name).click();
        return dialog(page, name);
      };
      await expect(button(page, 'Finish')).toBeVisible();
      const cancel = await press('Cancel Job');
      await cancel.getByRole('textbox', { name: 'Why' }).fill('It was the wrong machine');
      await cancel.getByRole('button', { name: 'Cancel Job' }).click();
      await expect(page.getByText(`${job_number} is cancelled.`)).toBeVisible();
      await page.keyboard.press('Escape'); // the menu stays open behind the dialog

      await expect(button(page, 'Reopen')).toBeVisible();
      await (await press('Reopen')).getByRole('button', { name: 'Reopen' }).click();
      await expect(page.getByText(`${job_number} can be changed again.`)).toBeVisible();
      expect(await jobOf(id)).toMatchObject({ status: 'open', cancellation_reason: null });

      await expect(button(page, 'Finish')).toBeVisible();
      const cost = await press('Enter Cost');
      await cost.locator('input').fill('120.50');
      await cost.getByRole('button', { name: 'Save' }).click();
      await expect(page.getByText(`The cost of ${job_number} is saved.`)).toBeVisible();
      expect(Number((await jobOf(id)).outside_cost)).toBe(120.5);
    });
  });
}
