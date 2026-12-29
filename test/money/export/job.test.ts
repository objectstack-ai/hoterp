import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ClearExports } from '../../../src/jobs/clear-exports.job';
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
  const room = await openAccountsOffice({ ...config, jobs: config.jobs!.filter(({ name }) => name === WorkOnExports.name || name === ClearExports.name).map((job) => ({ ...job, schedule })) } as typeof config);
  await room.empty();
  office = { ...room, ...exporting(room) };
});
afterAll(() => office?.close());

const work = () => office.stack.kernel.getService<any>('job').trigger(WorkOnExports.name);
const clear = () => office.stack.kernel.getService<any>('job').trigger(ClearExports.name);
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
  expect((await exportOf(id as string)).status).toBe('taking_back');
  await clear();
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
  await clear();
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

describe('an export with more bills than one run of the job can read', () => {
  const BILLS = 45;
  const system = { context: { isSystem: true } };
  /** Bills that say they have thousands of lines, so that each is read by itself. */
  const posted = async (taxed: number[]) => {
    await office.exported();
    const engine = office.stack.kernel.getService<any>('objectql');
    const { id: first } = await office.draftSalesBill({ lines: [{ price: 100 }] });
    expect(await office.press('erp_sales_bill', 'erp_post_sales_bill', first, 'accounts')).toMatchObject({ ok: true });
    await engine.update('erp_sales_bill', { id: first, last_line_number: 5001 }, system);
    const [{ id: _, bill_number: __, ...bill }] = await office.rows('erp_sales_bill', { id: first });
    const [{ id: ___, ...line }] = await office.rows('erp_sales_bill_line', { sales_bill: first });
    const ids = [first];
    while (ids.length < BILLS) {
      const { id } = await engine.insert('erp_sales_bill', bill, system);
      await engine.insert('erp_sales_bill_line', { ...line, sales_bill: id }, system);
      ids.push(id);
    }
    const [rate] = await office.stack.seed('erp_tax_rate', [{ name: `Tax ${first}`, percentage: 10 }]);
    for (const at of taxed) await office.stack.seed('erp_sales_bill_tax', [{ sales_bill: ids[at], tax_rate: rate.id, percentage: 10, taxed_amount: 100, tax: 10 }]);
  };
  /** The rows of every spreadsheet, and the parts it comes in. */
  const written = async (id: string) => {
    const files = await office.filesOf(id);
    return { files: files.map(({ sheet, part, rows, next, position }) => ({ sheet, part, rows, next, position })), rows: await Promise.all(files.map(({ sheet }) => office.sheet(id, sheet))) };
  };

  it.each([['no tax', []], ['tax on two of them, far apart', [2, 43]], ['tax on the last one', [44]]])('is made with %s, although each run is stopped half way', async (_what, taxed: number[]) => {
    await posted(taxed);
    const [{ id }] = (await office.stack.seed('erp_accounting_export', [{ through: day(), status: 'making', busy: true }])) as { id: string }[];
    const engine = office.stack.kernel.getService<any>('objectql');
    const find = engine.find;
    // The platform stops the job in each run when it has read the tax of 25 bills.
    let read = 0;
    const slow = vi.spyOn(engine, 'find').mockImplementation(function (this: unknown, ...given: any[]) {
      if (given[0] === 'erp_sales_bill_tax' && ++read > 25) throw new Error('timed out after 600000ms');
      return find.apply(engine, given);
    });
    let runs = 0;
    try {
      while ((await exportOf(id)).status === 'making' && ++runs < 12) {
        await left(id, {});
        read = 0;
        await work().catch(() => {});
      }
    } finally {
      slow.mockRestore();
    }
    expect(await exportOf(id)).toMatchObject({ status: 'made', failure: null });
    expect(runs).toBeGreaterThan(3); // The lines are read with their tax, and then the tax: 90 bills.
    expect((await office.sheet(id, 'sales_bill_taxes')).length).toBe(taxed.length);
    expect((await office.sheet(id, 'sales_bill_lines')).length).toBe(BILLS);

    // Made in one go it is the same.
    const slowly = await written(id);
    await office.takenBack(id);
    expect(await written(await office.exported())).toEqual(slowly);
  }, 120_000);
});

it('a server that is still at a spreadsheet without a row leaves the mark of another one that is further', async () => {
  const engine = office.stack.kernel.getService<any>('objectql');
  await office.exported();
  const { id: bill } = await office.draftSalesBill({ lines: [{ price: 100 }] });
  expect(await office.press('erp_sales_bill', 'erp_post_sales_bill', bill, 'accounts')).toMatchObject({ ok: true });
  const [{ id }] = (await office.stack.seed('erp_accounting_export', [{ through: day(), status: 'making', busy: true }])) as { id: string }[];
  await left(id, {});

  const [find, findOne, update] = [engine.find, engine.findOne, engine.update];
  // It stops before the tax, of which there is none.
  const stopped = vi.spyOn(engine, 'find').mockImplementation(function (this: unknown, ...given: any[]) {
    if (given[0] === 'erp_export_file' && given[1]?.where?.sheet === 'sales_bill_taxes') throw new Error('the server stops');
    return find.apply(engine, given);
  });
  await work().catch(() => {});
  stopped.mockRestore();
  expect((await office.filesOf(id)).at(-1)).toMatchObject({ sheet: 'sales_bill_lines' });
  await left(id, {});

  // It goes on, and right after it has looked how far it was, the other one is at the suppliers' bills.
  let isFurther = false;
  const slow = vi.spyOn(engine, 'findOne').mockImplementation(async function (this: unknown, ...given: any[]) {
    const found = await findOne.apply(engine, given);
    if (given[0] === 'erp_accounting_export' && JSON.stringify(given[1]).includes('empty_sheet') && !isFurther) {
      isFurther = true;
      await left(id, { empty_sheet: 'purchase_bill_taxes', empty_next: null });
    }
    return found;
  });
  const marks: string[] = [];
  const marking = vi.spyOn(engine, 'update').mockImplementation(function (this: unknown, ...given: any[]) {
    if (isFurther && given[0] === 'erp_accounting_export' && given[1].empty_sheet) marks.push(given[1].empty_sheet);
    return update.apply(engine, given);
  });
  try {
    await work();
  } finally {
    slow.mockRestore();
    marking.mockRestore();
  }
  expect(marks.slice(0, 2)).toEqual(['purchase_bill_taxes', 'customer_payments']);
  expect(await exportOf(id)).toMatchObject({ status: 'made', failure: null });
  expect(await office.column(id, 'sales_bills', 'total')).toEqual([100]);
}, 60_000);

describe('an export that stopped when all was collected, and goes on after something was taken back', () => {
  const engine = () => office.stack.kernel.getService<any>('objectql');
  /** A bill, a payment of 40.00 matched with it or a write-off, and an export that has all of it, and has not said yet that this is all. */
  const stoppedExport = async (isWrittenOff = false) => {
    const received = till(office);
    await office.exported();
    const { id: bill } = await office.draftSalesBill({ lines: [{ price: 100 }] });
    expect(await office.press('erp_sales_bill', 'erp_post_sales_bill', bill, 'accounts')).toMatchObject({ ok: true });
    const payment = isWrittenOff ? null : (await received.paid({ amount: 40, lines: [{ for: bill, amount: 40 }] })).id;
    if (isWrittenOff) expect(await received.writeOff([bill], 'will_not_be_paid', 'accountsManager')).toMatchObject({ ok: true });
    const [{ id }] = (await office.stack.seed('erp_accounting_export', [{ through: day(), status: 'making', busy: true }])) as { id: string }[];
    await left(id, {});
    const update = engine().update;
    const stopped = vi.spyOn(engine(), 'update').mockImplementation(function (this: unknown, ...given: any[]) {
      if (given[0] === 'erp_accounting_export' && given[1].collected_at) throw new Error('the server stops');
      return update.apply(engine(), given);
    });
    await work().catch(() => {});
    stopped.mockRestore();
    expect([(await exportOf(id)).collected_at ?? null, (await office.rows('erp_export_match', { accounting_export: id })).length]).toEqual([null, isWrittenOff ? 1 : 2]);
    const [match] = (await received.settledOn(bill)).filter(({ kind }) => kind === 'matched' || kind === 'written_off');
    return { received, id, bill, payment, match };
  };
  const goesOn = async (id: string) => {
    await left(id, {});
    await work();
    expect(await exportOf(id)).toMatchObject({ status: 'made' });
  };

  it('has no match of a bill that was reversed', async () => {
    const { received, id, bill, payment, match } = await stoppedExport();
    expect(await received.undo(match.id)).toMatchObject({ ok: true });
    await received.reverseBill(bill);
    await goesOn(id);
    expect(await office.documentsIn(id)).toEqual([payment]);
    expect([await office.matchesIn(id), await office.column(id, 'customer_payments', 'amount', 'settled')]).toEqual([0, [[40, null]]]);
    const next = await office.exported();
    expect([await office.documentsIn(next), await office.matchesIn(next)]).toEqual([[], 0]);
  }, 60_000);

  it('has no write-off of a bill that was reversed', async () => {
    const { received, id, bill, match } = await stoppedExport(true);
    expect(await received.undo(match.id, 'accountsManager')).toMatchObject({ ok: true });
    await received.reverseBill(bill);
    await goesOn(id);
    expect([await office.documentsIn(id), await office.matchesIn(id)]).toEqual([[], 0]);
    const next = await office.exported();
    expect([await office.documentsIn(next), await office.matchesIn(next)]).toEqual([[], 0]);
  }, 60_000);

  it('has no match that was undone', async () => {
    const { received, id, bill, payment, match } = await stoppedExport();
    expect(await received.undo(match.id)).toMatchObject({ ok: true });
    await goesOn(id);
    expect(await office.documentsIn(id)).toEqual([bill, payment].sort());
    expect([await office.matchesIn(id), await office.column(id, 'customer_payments', 'settled')]).toEqual([0, [null]]);
    const next = await office.exported();
    expect([await office.documentsIn(next), await office.matchesIn(next)]).toEqual([[], 0]);
  }, 60_000);
});

describe('EX-03-247 an export that stopped', () => {
  const engine = () => office.stack.kernel.getService<any>('objectql');
  /** One bill, and an export of it for which there is no room. */
  const stopped = async () => {
    await office.exported();
    const { id: bill } = await office.draftSalesBill({ lines: [{ price: 100 }] });
    expect(await office.press('erp_sales_bill', 'erp_post_sales_bill', bill, 'accounts')).toMatchObject({ ok: true });
    const insert = engine().insert;
    const full = vi.spyOn(engine(), 'insert').mockImplementation(function (this: unknown, ...given: any[]) {
      if (given[0] === 'erp_export_file') throw new Error('No space left on the storage');
      return insert.apply(engine(), given);
    });
    const { data } = await office.make();
    return { bill, id: data.id as string, data, thereIsRoom: () => full.mockRestore() };
  };

  it('says what stopped it, holds up the next one, and is taken back', async () => {
    const { bill, id, data, thereIsRoom } = await stopped();
    try {
      expect(data).toMatchObject({ status: 'making', outcome: 'stopped' });
      const there = await exportOf(id);
      expect(there).toMatchObject({ status: 'making', failure: expect.stringContaining('No space left on the storage') });
      expect(await office.filesOf(id)).toEqual([]);
      const refused = await office.make();
      expect(refused).toMatchObject({ status: 409, code: 'EXPORT_BUSY', message: expect.stringContaining(`${there.export_number} is still being made`) });
      // The job tries again, and it is still full.
      await left(id, {});
      await work().catch(() => {});
      expect(await exportOf(id)).toMatchObject({ status: 'making', failure: expect.stringContaining('No space left') });
      expect(await office.takeBack(id, 'accounts')).toMatchObject({ ok: false });
    } finally {
      thereIsRoom();
    }
    expect(await office.takeBack(id)).toMatchObject({ ok: true, data: { status: 'taken_back' } });
    expect([await office.documentsIn(id), await exportOf(id)]).toMatchObject([[], { status: 'taken_back', failure: null, busy: null }]);
    const next = await office.exported();
    expect(await office.documentsIn(next)).toEqual([bill]);
  }, 60_000);

  it('goes on by itself when there is room again', async () => {
    const { bill, id, thereIsRoom } = await stopped();
    thereIsRoom();
    await left(id, {});
    await work();
    expect(await exportOf(id)).toMatchObject({ status: 'made', failure: null });
    expect([await office.documentsIn(id), await office.column(id, 'sales_bills', 'total')]).toEqual([[bill], [100]]);
  }, 60_000);
});

it('has what was posted while it was collecting, also behind the place that it had reached', async () => {
  const engine = office.stack.kernel.getService<any>('objectql');
  const received = till(office);
  await office.exported();
  const owes = async () => {
    const { id } = await office.draftSalesBill({ lines: [{ price: 100 }] });
    expect(await office.press('erp_sales_bill', 'erp_post_sales_bill', id, 'accounts')).toMatchObject({ ok: true });
    return id;
  };
  const first = await owes();
  const late: string[] = [];
  const find = engine.find;
  // All bills and payments of customers have been looked at when it comes to those of suppliers, and their matches when it comes to the entries of suppliers. Something is posted each time.
  const waiting = ['erp_purchase_bill', 'erp_payable_entry'];
  const beside = vi.spyOn(engine, 'find').mockImplementation(async function (this: unknown, ...given: any[]) {
    if (given[0] === waiting[0] && JSON.stringify(given[1]).includes('$lte')) {
      waiting.shift();
      const bill = await owes();
      late.push(bill, (await received.paid({ amount: 40, lines: [{ for: bill, amount: 40 }] })).id);
    }
    return find.apply(engine, given);
  });
  let id: string;
  try {
    id = await office.exported();
  } finally {
    beside.mockRestore();
  }
  expect([late.length, waiting]).toEqual([4, []]);
  expect(await office.documentsIn(id)).toEqual([first, ...late].sort());
  expect(await office.matchesIn(id)).toBe(2);
  const next = await office.exported();
  expect([await office.documentsIn(next), await office.matchesIn(next)]).toEqual([[], 0]);
}, 60_000);

it('has what a slow posting shows only later, and says when its last look began', async () => {
  const engine = office.stack.kernel.getService<any>('objectql');
  await office.exported();
  const { id: slow } = await office.draftSalesBill({ lines: [{ price: 100 }] });
  const find = engine.find;
  const looks: number[] = [];
  let isPosted = false;
  const beside = vi.spyOn(engine, 'find').mockImplementation(async function (this: unknown, ...given: any[]) {
    if (given[0] === 'erp_sales_bill' && JSON.stringify(given[1]).includes('"accounting_export":null')) looks.push(Date.now());
    if (given[0] === 'erp_purchase_bill' && !isPosted && JSON.stringify(given[1]).includes('$lte')) {
      isPosted = true;
      expect(await office.press('erp_sales_bill', 'erp_post_sales_bill', slow, 'accounts')).toMatchObject({ ok: true });
      // It began a minute ago.
      await engine.update('erp_sales_bill', { id: slow, posted_at: new Date(Date.now() - 60_000).toISOString() }, { context: { isSystem: true } });
    }
    return find.apply(engine, given);
  });
  let id: string;
  try {
    id = await office.exported();
  } finally {
    beside.mockRestore();
  }
  expect(await office.documentsIn(id)).toEqual([slow]);
  expect(Date.parse((await exportOf(id)).collected_at)).toBeLessThanOrEqual(looks.at(-1)!);
}, 60_000);
