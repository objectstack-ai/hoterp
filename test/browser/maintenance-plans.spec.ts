import { devices, expect, test } from '@playwright/test';
import { runWorkshop } from '../equipment/workshop';
import { day } from '../fixtures/stock-company';
import { openAs } from './sign-in';

let room: Awaited<ReturnType<typeof runWorkshop>>;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  room = await runWorkshop();
});
test.afterAll(() => room?.close());

const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
for (const [screen, use] of [['a desktop', {}], ['a phone', phone]] as const)
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('a technician makes the job of a plan now, and stands on it', async ({ page }) => {
      const plan = await room.plan({ machine: 'LIFT', name: `Service on ${screen}`, every: [90, 'days'], first_due_on: day(20), steps: ['Check the chain', 'Grease the mast'], parts: [['BELT', 1]] });
      await openAs(page, room.app, room.users.technician, `erp_maintenance_plan/record/${plan.id}`);
      await page.getByRole('button', { name: 'Make Job Now' }).click();
      await expect(page).toHaveURL(/erp_maintenance_job\/record\//);
      const [job] = (await room.rows('erp_maintenance_job')).filter((one) => one.plan === plan.id);
      await expect(page.getByText(job.job_number).first()).toBeVisible();
      await expect(page.getByText('Grease the mast').first()).toBeVisible();

      // Pressed again, the plan names the job that is there.
      await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_maintenance_plan/record/${plan.id}`);
      await page.getByRole('button', { name: 'Make Job Now' }).click();
      await expect(page.getByText(`already has a job that is not finished: ${job.job_number}`).first()).toBeVisible();
    });

    test('a maintenance manager makes a plan, and sees when it is next due', async ({ page }) => {
      const name = `Oil the saw on ${screen}`;
      await openAs(page, room.app, room.users.maintenanceManager, 'erp_maintenance_plan/new');
      const form = page.getByRole('main');
      await form.getByRole('textbox', { name: /^Name/ }).fill(name);
      await form.getByRole('button', { name: 'Browse all records' }).first().click();
      await page.getByRole('dialog').getByText('Panel Saw').click();
      await form.getByRole('spinbutton', { name: /^Every/ }).fill('2');
      await form.getByLabel(/^First Due On/).fill(day(12));
      await page.getByRole('button', { name: /^(Create|Save)/ }).last().click();
      const saved = async () => (await room.rows('erp_maintenance_plan')).filter((one) => one.name === name).map(({ every, every_unit, next_due_on }) => [Number(every), every_unit, new Date(next_due_on).toISOString().slice(0, 10)]);
      await expect.poll(saved, { timeout: 15_000 }).toEqual([[2, 'months', day(12)]]);
    });
  });
