import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { WorkOnExports } from '../../../src/jobs/work-on-exports.job';
import config from '../../fixtures/config';
import { day } from '../../fixtures/stock-company';
import { openAccountsOffice, type AccountsOffice } from '../accounts-office';
import { till } from '../till';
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
  expect(await office.takeBack(id as string)).toMatchObject({ status: 409, code: 'EXPORT_BUSY', message: answer.message });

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

it.each(['erp_sales_bill', 'erp_receivable_entry'])('a server that is slow at %s brings nothing any more when another one writes the files', async (object) => {
  const engine = office.stack.kernel.getService<any>('objectql');
  const received = till(office);
  const owes = async () => {
    const { id } = await office.draftSalesBill({ lines: [{ price: 100 }] });
    expect(await office.press('erp_sales_bill', 'erp_post_sales_bill', id, 'accounts')).toMatchObject({ ok: true });
    return id;
  };
  await office.exported();
  const [bill, other] = [await owes(), await owes()];
  await received.paid({ amount: 40, lines: [{ for: bill, amount: 40 }] });
  const { id: payment } = await received.paid({ amount: 60 });
  const [{ id }] = await office.stack.seed('erp_accounting_export', [{ through: day(), status: 'making', busy: true }]) as { id: string }[];
  await left(id, {});

  const [find, insert] = [engine.find, engine.insert];
  let late: string | undefined;
  let isSlow = false;
  let there: unknown;
  // The other server stops when it has written almost all files.
  const stopped = vi.spyOn(engine, 'insert').mockImplementation(function (this: unknown, ...given: any[]) {
    if (isSlow && given[0] === 'erp_export_file' && given[1].sheet === 'quickbooks_invoices') throw new Error('the server stops');
    return insert.apply(engine, given);
  });
  const slow = vi.spyOn(engine, 'find').mockImplementation(async function (this: unknown, ...given: any[]) {
    if (given[0] === object && !isSlow && JSON.stringify(given[1]).includes('$lte')) {
      isSlow = true;
      await left(id, {});
      await work().catch(() => {});
      there = [Boolean((await exportOf(id)).collected_at), (await office.filesOf(id)).map(({ sheet }) => sheet).includes('matches')];
      if (object === 'erp_sales_bill') late = await owes();
      else await received.match([other, payment]);
    }
    return find.apply(engine, given);
  });
  try {
    await work();
  } finally {
    slow.mockRestore();
    stopped.mockRestore();
  }
  expect(there).toEqual([true, true]);
  await left(id, {});
  await work();
  expect(await exportOf(id)).toMatchObject({ status: 'made' });
  // What is in it is in its files, and what came meanwhile is in the next one.
  const documents = (await office.documentsIn(id)).length;
  expect([(await office.sheet(id, 'sales_bills')).length + (await office.sheet(id, 'customer_payments')).length, await office.matchesIn(id)]).toEqual([documents, 1]);
  expect((await office.rows('erp_export_match', { accounting_export: id })).length).toBe(2);
  const next = await office.exported();
  if (late) expect(await office.documentsIn(next)).toEqual([late]);
  else expect(await office.column(next, 'matches', 'amount')).toEqual([60]);
}, 60_000);
