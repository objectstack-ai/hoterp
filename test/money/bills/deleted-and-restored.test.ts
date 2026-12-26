import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openAccountsOffice, type AccountsOffice, type BillLineOf } from '../accounts-office';

/** A draft bill or credit that is deleted goes to the recycle bin with its lines and its tax, and the owner of the installation gets it back as it was (#459). */
describe.each([['erp_sales_bill', 'draftSalesBill', 'erp_post_sales_bill'], ['erp_purchase_bill', 'draftPurchaseBill', 'erp_post_purchase_bill']] as const)('A draft of %s is deleted and restored', (object, draft, post) => {
  let office: AccountsOffice;
  let owner: string;
  const field = object.slice(4);
  beforeAll(async () => {
    office = await openAccountsOffice();
    owner = await office.stack.signIn();
  });
  afterAll(() => office?.close());
  beforeEach(async () => {
    await office.empty();
    await office.rate(20);
    await office.rate(5);
  });

  const LINES: BillLineOf[] = [{ quantity: 3, price: 33.335, discount: 10, tax: '20 percent' }, { quantity: 2, price: 10, tax: '5 percent' }, { price: 7, tax: null }];
  const remove = (id: string, by: 'accounts' | 'accountsManager' = 'accounts') => office.call(by, 'DELETE', `/data/${object}/${id}`);
  const restore = async (id: string) => {
    const [entry] = await office.rows('sys_recycle_bin', { object_name: object, record_id: id });
    const answer = await office.stack.apiAs(owner, 'POST', `/data/${object}/recycle-bin/${entry.id}/restore`, {});
    expect(answer.status, await answer.clone().text()).toBe(200);
  };
  const rowsOfBill = (id: string, rows: '_line' | '_tax') => office.rows(object + rows, { [field]: id });
  /** The bill, its lines and its tax with every field but who changed them last and when. */
  const all = async (id: string) => {
    const asEntered = (rows: Record<string, unknown>[]) => rows.map(({ updated_at: _at, updated_by: _by, ...fields }) => fields).sort((a, b) => (String(a.id) < String(b.id) ? -1 : 1));
    return { bill: asEntered(await office.rows(object, { id })), lines: asEntered(await rowsOfBill(id, '_line')), tax: asEntered(await rowsOfBill(id, '_tax')) };
  };
  const posted = async (id: string) => {
    if (object === 'erp_purchase_bill') await office.call('accounts', 'PATCH', `/data/${object}/${id}`, { supplier_bill_number: `PAPER-${id}`, total_on_paper: (await office.amounts(object, id)).total });
    expect(await office.press(object, post, id, 'accounts')).toMatchObject({ ok: true });
  };

  it.each(['accounts', 'accountsManager'] as const)('by %s: it has the same lines, tax and totals as before', async (by) => {
    const { id } = await office[draft]({ lines: LINES });
    if (object === 'erp_purchase_bill') {
      const [row] = await office.rows('erp_purchase_bill_tax', { purchase_bill: id, percentage: 20 });
      expect(await office.call('accounts', 'PATCH', `/data/erp_purchase_bill_tax/${row.id}`, { tax: 18.01 })).toMatchObject({ ok: true });
    }
    const before = await all(id);
    expect([before.lines.length, before.tax.length]).toEqual([3, 2]);
    expect(await office.amounts(object, id)).toMatchObject({ net: 117, tax: object === 'erp_purchase_bill' ? 19.01 : 19 });
    expect(await remove(id, by)).toMatchObject({ ok: true });
    expect(await all(id)).toEqual({ bill: [], lines: [], tax: [] });
    await restore(id);
    expect(await all(id)).toEqual(before);
  });

  it('its lines and its tax follow the rules again, and it can be posted', async () => {
    const { id, lines } = await office[draft]({ lines: LINES });
    await remove(id);
    await restore(id);
    expect(await office.call('accounts', 'PATCH', `/data/${object}_line/${lines[1]}`, { price: 20 })).toMatchObject({ ok: true });
    expect(await office.amounts(object, id)).toMatchObject({ net: 137, tax: 20, total: 157 });
    await posted(id);
    expect(await office.call('accounts', 'PATCH', `/data/${object}_line/${lines[1]}`, { price: 30 })).toMatchObject({ ok: false, status: 409 });
    expect(await remove(id)).toMatchObject({ ok: false });
    expect(await rowsOfBill(id, '_line')).toHaveLength(3);
  });

  it('a credit too, with what it takes from the bill that it credits', async () => {
    const bill = await office[draft]({ lines: LINES });
    await posted(bill.id);
    const [first, second] = bill.lines;
    const { id } = await office[draft]({ kind: 'credit', lines: [{ credited_line: first, price_only: true, quantity: 1, price: 5 }, { credited_line: second, price_only: true, quantity: 1, price: 2 }] });
    const before = await all(id);
    expect([before.lines.length, before.tax.length]).toEqual([2, 2]);
    expect(await remove(id)).toMatchObject({ ok: true });
    expect(await all(id)).toEqual({ bill: [], lines: [], tax: [] });
    await restore(id);
    expect(await all(id)).toEqual(before);
  });

  it('nobody deletes a row of the tax by itself, although whoever deletes the bill has the right to', async () => {
    const { id } = await office[draft]({ lines: LINES });
    const before = await all(id);
    const row = String(before.tax[0].id);
    const doors: [string, string, unknown?][] = [
      ['DELETE', `/data/${object}_tax/${row}`], ['POST', `/data/${object}_tax/deleteMany`, { ids: [row] }],
      ['POST', '/batch', { operations: [{ object: `${object}_tax`, action: 'delete', id: row }], atomic: true }],
    ];
    for (const [method, path, body] of doors) {
      expect(await office.call('accountsManager', method, path, body as object), path).toMatchObject({ ok: false, status: 405 });
      expect((await office.stack.apiAs(owner, method, path, body as object)).status, path).toBe(405);
    }
    expect(await all(id)).toEqual(before);
  });
});
