import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import config from '../../objectstack.config';
import { openCosting, type Costingroom } from '../costs/costing-room';
import { day } from '../fixtures/stock-company';
import { allRows, beforeTheClosing, changedRows, savedRows } from '../mixed/saved-rows';
import { exporting } from './export/acts';

// The last step of the story of Maple Lane Furniture: knobs in the wrong colour that all went back, what everything costs, the closing of its first month, and an export of that month. The real job and the real buttons write it, on the company as
// it is without, which this test does. After a change of the story, of the demo company, of costs, closings or exports, `pnpm vitest run test/money/demo-saved.test.ts -u` saves it anew, after all other
// saved data: test/quality/demo-saved.test.ts says what comes before.
const SAVED = '../../src/data/money/closed-month.json';
/** Everything the story has in its first month, and nothing that is still to be posted. */
const MONTH_ENDS = 31;
const MINUTE = 60_000;

/** So that *Added to Goods That Are Gone* and *Credited Short* have something: a courier brought 120 knobs of the wrong colour, all went back, and the supplier kept 18.00 for the trouble. */
const knobs = async (company: Costingroom, at: (ago: number, time: string) => void, later: (minutes: number) => void) => {
  const well = async (answer: ReturnType<Costingroom['press']>) => {
    const { ok, message, data } = await answer;
    expect(ok, message).toBe(true);
    return data;
  };
  const post = async (bill: string, supplier_bill_number: string, total_on_paper: number, more = {}) => {
    await well(company.call('accountsManager', 'PATCH', `/data/erp_purchase_bill/${bill}`, { supplier_bill_number, total_on_paper, ...more }));
    later(2);
    await well(company.press('erp_purchase_bill', 'erp_post_purchase_bill', bill, 'accountsManager'));
  };
  const order = await company.confirmed('purchase', { with: 'S-1004', warehouse: company.idOf('WORKSHOP'), lines: [{ item: 'KNB-32', quantity: 120, price: 0.95, warehouse: 'WORKSHOP' }] });
  at(24, '10:20');
  const receipt = await company.received({ with: 'S-1004', warehouse: 'WORKSHOP', supplier_document_number: 'AF-9177', lines: [{ for: order.lines[0]!, quantity: 120 }] });
  at(23, '16:10');
  const freight = await company.entered({ kind: 'added_cost', amount: 14, note: 'The courier for the knobs.' }, [{ receipt_line: receipt.lines[0] }], 'accountsManager');
  later(3);
  await well(company.postEntry(freight, 'accountsManager'));
  later(5);
  const [bill] = (await well(company.press('erp_purchase_receipt', 'erp_bill_receipts', receipt.id, 'accountsManager'))).drafts;
  // This supplier is paid 10 days from the end of the month, and that moves nearer each day. So the due date is entered.
  await post(bill.id, 'AF-9177', 114, { due_date: day(36) });
  at(22, '11:30');
  await company.cameBack('purchase', receipt, company.some(receipt, 120));
  at(16, '15:40');
  const [billed] = await company.rows('erp_purchase_bill_line', { purchase_bill: bill.id });
  const credit = await well(company.call('accountsManager', 'POST', '/data/erp_purchase_bill', { kind: 'credit', supplier: company.idOf('S-1004'), note: 'They kept 18.00 for the trouble.' }));
  await well(company.call('accountsManager', 'POST', '/data/erp_purchase_bill_line', { purchase_bill: credit.id, credited_line: billed!.id, quantity: 120, amount: 96 }));
  await post(credit.id, 'AF-9177-C', 96);
};

describe('The closed month of Maple Lane Furniture', () => {
  let company: Costingroom;
  beforeAll(async () => {
    vi.stubEnv('OS_LOCALIZATION_CURRENCY', 'USD');
    const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
    company = await openCosting({ data: [staff, ...beforeTheClosing(config.data!)] });
    for (const object of ['erp_item', 'erp_warehouse', 'erp_supplier']) for (const { id, code } of await company.rows(object)) company.know(code, id);
  });
  afterAll(async () => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    await company?.close();
  });

  it('is saved as the job and the buttons write it, and changes nothing else', async () => {
    const midnight = Date.parse(day());
    const before = await allRows(company);
    const moment = (ago: number, time: string) => {
      const [hours, minutes] = time.split(':').map(Number);
      return midnight - ago * 1440 * MINUTE + (hours! * 60 + minutes!) * MINUTE;
    };
    const at = (ago: number, time: string) => void vi.useFakeTimers({ toFake: ['Date'], now: moment(ago, time) });
    at(26, '09:15');
    const later = (minutes: number) => vi.setSystemTime(Date.now() + minutes * MINUTE);
    await knobs(company, at, later);
    // Yesterday evening, when everything of the story was posted.
    at(1, '20:00');
    expect(await company.run()).toBeUndefined();
    later(10);
    // Once more, as every ten minutes: what the first run wrote for the documents counts as posted a moment ago.
    expect(await company.run()).toBeUndefined();
    await company.valuesAddUp();
    later(25);
    const closed_through = new Date(midnight - MONTH_ENDS * 1440 * MINUTE).toISOString().slice(0, 10);
    expect(await company.call('manager', 'POST', '/data/erp_stock_closing', { closed_through })).toMatchObject({ ok: true });
    later(5);
    const closing = await company.call('accountsManager', 'POST', '/actions/erp_accounts_closing/erp_close_accounts', { params: { closed_through, note: 'Our first month' } });
    expect(closing, closing.message).toMatchObject({ ok: true, data: { closed: closed_through } });
    later(10);
    const made = await exporting(company).make(closed_through, 'accountsManager');
    expect(made).toMatchObject({ ok: true, data: { status: 'made' } });
    vi.useRealTimers(); // some documents have a field that says which day it is
    const after = await allRows(company);
    after.set('erp_job_turn', new Map()); // whose turn at the job it is belongs to the installation, not to its data
    // The job takes the items in another order each time, and a second or two for them. ⛔ No seconds, or the file would never be the same twice.
    for (const [object, rows] of after)
      for (const [id, row] of rows)
        if (!before.get(object)!.has(id))
          for (const [field, value] of Object.entries(row))
            if (typeof value === 'string' && /^\d{4}-\d\d-\d\dT/.test(value) && Date.parse(value) >= moment(26, '09:15')) row[field] = new Date(Math.floor(Date.parse(value) / MINUTE) * MINUTE).toISOString();

    const changed = changedRows(before, after);
    expect(changed.filter((one) => !/^erp_(sales_bill|purchase_bill|customer_payment|supplier_payment) \S+: accounting_export$/.test(one))).toEqual([]);
    // Loading the closings writes the first two, as closing does.
    const { erp_stock_open: _, erp_accounts_open: __, ...rows } = await savedRows(company, before, after, midnight, { called: 'month' });
    const saved = { ...rows, exported: changed.map((one) => one.split(/[ :]/)[1]!).sort() };
    // One row in a line.
    const text = Object.entries(saved).map(([name, some]) => ` ${JSON.stringify(name)}: [\n${some.map((row) => `  ${JSON.stringify(row)}`).join(',\n')}\n ]`).join(',\n');
    await expect(`{\n${text}\n}\n`).toMatchFileSnapshot(SAVED);
  }, 300_000);
});
