import { afterAll, beforeAll, expect, it } from 'vitest';
import { WorkOnExports } from '../../../src/jobs/work-on-exports.job';
import config from '../../fixtures/config';
import { day } from '../../fixtures/stock-company';
import { openAccountsOffice, type AccountsOffice } from '../accounts-office';
import { exporting } from './acts';

let office: AccountsOffice & ReturnType<typeof exporting>;
beforeAll(async () => {
  process.env.OS_AUTOMATION_SCHEDULED_WORK_ENABLED = 'true'; // without it no job runs; the deployment files set it
  // Only the test starts it: the clock would do it a second time.
  const schedule = { type: 'cron', expression: '0 0 29 2 *' };
  const room = await openAccountsOffice({ ...config, jobs: config.jobs!.filter(({ name }) => name === WorkOnExports.name).map((job) => ({ ...job, schedule })) } as typeof config);
  await room.empty();
  office = { ...room, ...exporting(room) };
});
afterAll(() => office?.close());

const work = () => office.stack.kernel.getService<any>('job').trigger(WorkOnExports.name);
const exportOf = async (id: string) => (await office.rows('erp_accounting_export', { id }))[0];
/** As a server leaves an export that stopped some minutes ago. */
const left = (id: string, values: Record<string, unknown>) =>
  office.stack.kernel.getService<any>('objectql').update('erp_accounting_export', { id, busy: true, updated_at: new Date(Date.now() - 300_000).toISOString(), ...values }, { context: { isSystem: true, skipAudit: true, preserveAudit: true } });

it('finishes an export that a button left, and one that was being taken back', async () => {
  const bills: string[] = [];
  for (const price of [10, 20]) {
    const { id } = await office.draftSalesBill({ lines: [{ price }] });
    expect(await office.press('erp_sales_bill', 'erp_post_sales_bill', id, 'accounts')).toMatchObject({ ok: true });
    bills.push(id);
  }
  // It stopped after it had begun: nothing is in it yet.
  const [{ id }] = await office.stack.seed('erp_accounting_export', [{ through: day(), status: 'making', busy: true }]);
  // Meanwhile nobody makes another one, or takes one back.
  const answer = await office.make();
  expect(answer).toMatchObject({ status: 409, code: 'EXPORT_BUSY' });
  expect(answer.message).toBe(`${(await exportOf(id as string)).export_number} is still being made. Try again when it is done.`);

  // Someone may be at it: the job waits for half a minute.
  await work();
  expect((await exportOf(id as string)).status).toBe('making');
  await left(id as string, {});
  await work();
  expect(await exportOf(id as string)).toMatchObject({ status: 'made', busy: null });
  expect(await office.documentsIn(id as string)).toEqual(bills.sort());
  expect(await office.column(id as string, 'sales_bills', 'total')).toEqual([10, 20]);

  // It goes on where it stopped: the second part of a file is there, and the job writes no row twice.
  const files = await office.filesOf(id as string);
  await left(id as string, { status: 'making' });
  await work();
  expect(await office.filesOf(id as string)).toEqual(files);
  expect(await office.column(id as string, 'sales_bills', 'total')).toEqual([10, 20]);

  await left(id as string, { status: 'taking_back' });
  await work();
  expect(await exportOf(id as string)).toMatchObject({ status: 'taken_back', busy: null, clearing: null });
  expect([await office.documentsIn(id as string), await office.filesOf(id as string), await office.rows('erp_export_row')]).toEqual([[], [], []]);
});

it('deletes the files of an export that was taken back, which another one does not wait for', async () => {
  const { data: { id } } = await office.make();
  const [file] = await office.filesOf(id);
  expect(file).toBeTruthy();
  // As a button leaves it that had no time for the files: what was in it is free.
  for (const object of ['erp_sales_bill', 'erp_export_match']) for (const row of await office.rows(object, { accounting_export: id })) {
    const engine = office.stack.kernel.getService<any>('objectql');
    if (object === 'erp_sales_bill') await engine.update(object, { id: row.id, accounting_export: null }, { context: { isSystem: true } });
    else await engine.delete(object, { where: { id: row.id }, context: { isSystem: true } });
  }
  await left(id, { status: 'taken_back', busy: null, clearing: true });
  const next = await office.make();
  expect(next).toMatchObject({ ok: true, data: { status: 'made' } });
  const files = await office.filesOf(next.data.id);
  await work();
  expect(await exportOf(id)).toMatchObject({ status: 'taken_back', busy: null, clearing: null });
  expect(await office.filesOf(id)).toEqual([]);
  // Those of the other one stay.
  expect(await office.filesOf(next.data.id)).toEqual(files);
});
