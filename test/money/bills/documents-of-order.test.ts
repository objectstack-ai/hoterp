import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { wrongOnTabsOfOrders } from '../../orders/balance-of-orders';
import { goods } from '../../orders/goods/acts';
import { returning } from '../../orders/returns/acts';
import { openAccountsOffice, type AccountsOffice } from '../accounts-office';
import { billing } from './acts';
import { billingFromSuppliers } from './supplier-acts';

/**
 * The page of an order leads to its receipts or deliveries and to its bills: hoterp#523. A tab finds only lines that name the order, so this asks for them as the page does. That every way of saving, posting and reversing
 * writes what the tabs need is held after every test of goods and bills, by `wrongOnTabsOfOrders`.
 */
const DOCUMENTS = ['erp_delivery', 'erp_purchase_receipt', 'erp_sales_bill', 'erp_purchase_bill'];
describe('The documents of an order', () => {
  let office: AccountsOffice;
  let moving: ReturnType<typeof goods> & ReturnType<typeof returning>;
  let suppliers: ReturnType<typeof billingFromSuppliers>;
  let customers: ReturnType<typeof billing>;
  beforeAll(async () => {
    process.env.OS_AUTOMATION_SCHEDULED_WORK_ENABLED = 'true'; // without it no job runs; the deployment files set it
    office = await openAccountsOffice();
    const acts = goods(office);
    moving = { ...acts, ...returning({ ...office, ...acts }) };
    suppliers = billingFromSuppliers(office);
    customers = billing(office);
  });
  afterAll(() => office?.close());
  beforeEach(() => office.empty());
  afterEach(async () => expect(await wrongOnTabsOfOrders(office.rows, DOCUMENTS)).toEqual([]));

  const asked = (object: string, order: { id: string }, by: Parameters<AccountsOffice['call']>[0]) => {
    const field = /delivery|sales/.test(object) ? 'sales_order' : 'purchase_order';
    return office.call(by, 'GET', `/data/${object}_line?populate=${object.slice(4)}&filter=${encodeURIComponent(JSON.stringify([field, '=', order.id]))}`);
  };
  /** What a tab lists: the number of the document, its status and the quantity. */
  const tab = async (object: string, order: { id: string }, by: Parameters<AccountsOffice['call']>[0] = 'accountsManager') => {
    const document = object.slice(4);
    const answer = await asked(object, order, by);
    expect(answer, answer.message).toMatchObject({ ok: true });
    return (answer.data.records as Record<string, any>[])
      .map((line) => [line[document].receipt_number ?? line[document].delivery_number ?? line[document].bill_number, line.document_status, Number(line.quantity)] as const)
      .sort(([a], [b]) => (a < b ? -1 : 1));
  };
  const desks = (quantity: number, price = 100) => ({ lines: [{ item: 'DESK', quantity, price }] });

  it('a purchase order lists two receipts, a return, a bill and a credit', async () => {
    const order = await suppliers.bought(desks(10));
    const first = await suppliers.came(order.lines[0], 6);
    const second = await suppliers.came(order.lines[0], 4);
    const back = await moving.cameBack('purchase', second, moving.some(second, 1));
    expect(await tab('erp_purchase_receipt', order)).toEqual([[first.number, 'posted', 6], [second.number, 'posted', 4], [back.number, 'posted', 1]]);

    const bill = await suppliers.billed({ id: order.id });
    const [{ bill_number }] = await office.rows('erp_purchase_bill', { id: bill.id });
    expect(await tab('erp_purchase_bill', order)).toEqual([[bill_number, 'posted', 9]]);
    const again = await moving.cameBack('purchase', first, moving.some(first, 2));
    expect(await office.press('erp_purchase_order', 'erp_credit_purchase_orders', order.id, 'accounts')).toMatchObject({ ok: true });
    expect(await tab('erp_purchase_bill', order)).toMatchObject([[bill_number, 'posted', 9], [expect.any(String), 'draft', 2]]);
    expect(await tab('erp_purchase_receipt', order)).toContainEqual([again.number, 'posted', 2]);
  });

  it('a sales order lists its deliveries, a return and its bill', async () => {
    const order = await customers.ordered(desks(5));
    const sent = await customers.delivered(order.lines[0], 5);
    const back = await moving.cameBack('sales', sent, moving.some(sent, 1));
    const bill = await customers.billed({ id: order.id });
    const [{ bill_number }] = await office.rows('erp_sales_bill', { id: bill.id });
    expect(await tab('erp_delivery', order)).toEqual([[sent.number, 'posted', 5], [back.number, 'posted', 1]]);
    expect(await tab('erp_sales_bill', order)).toEqual([[bill_number, 'posted', 4]]);
  });

  it('a receipt and a bill for two orders are on both, each with its own part', async () => {
    const [one, two] = [await suppliers.bought(desks(3)), await suppliers.bought(desks(7))];
    const receipt = await moving.received({ with: 'MILL', lines: [{ for: one.lines[0], quantity: 3 }, { for: two.lines[0], quantity: 7 }] });
    const bill = await suppliers.billed([{ id: one.id }, { id: two.id }]);
    const [{ bill_number }] = await office.rows('erp_purchase_bill', { id: bill.id });
    for (const [order, quantity] of [[one, 3], [two, 7]] as const) {
      expect(await tab('erp_purchase_receipt', order)).toEqual([[receipt.number, 'posted', quantity]]);
      expect(await tab('erp_purchase_bill', order)).toEqual([[bill_number, 'posted', quantity]]);
    }
  });

  it('what is reversed says so, and what reverses it is there too', async () => {
    const order = await suppliers.bought(desks(3));
    const receipt = await suppliers.came(order.lines[0], 3);
    const bill = await suppliers.billed({ id: order.id });
    await suppliers.reversed(bill);
    await moving.reversed('purchase', receipt);
    for (const object of ['erp_purchase_receipt', 'erp_purchase_bill']) expect((await tab(object, order)).map(([, status]) => status).sort()).toEqual(['reversal', 'reversed']);
  });

  it('a line of a draft goes with its order line, and nobody writes the order or the status by hand', async () => {
    const [one, two] = [await suppliers.bought(desks(3)), await suppliers.bought(desks(7))];
    const draft = await moving.draftGoods('purchase', { with: 'MILL', lines: [{ for: one.lines[0], quantity: 1 }] });
    expect(await tab('erp_purchase_receipt', one)).toEqual([[draft.number, 'draft', 1]]);
    await moving.editGoods('purchase', draft.lines[0], { order_line: two.lines[0] });
    expect(await tab('erp_purchase_receipt', one)).toEqual([]);
    await moving.editGoods('purchase', draft.lines[0], { purchase_order: one.id, document_status: 'posted' });
    expect(await tab('erp_purchase_receipt', two)).toEqual([[draft.number, 'draft', 1]]);
  });

  it('a line of a bill without an order names none, also when it named one before', async () => {
    const order = await suppliers.bought(desks(3));
    await suppliers.came(order.lines[0], 3);
    const [bill] = await suppliers.made(suppliers.bill({ id: order.id }));
    const [line] = await office.rows('erp_purchase_bill_line', { purchase_bill: bill.id });
    expect(await suppliers.editBillLine(line.id, { order_line: null, description: 'Freight', price: 5 })).toMatchObject({ ok: true });
    expect(await tab('erp_purchase_bill', order)).toEqual([]);
  });

  it('whoever may not read bills gets none of them', async () => {
    const order = await suppliers.bought(desks(3));
    await suppliers.came(order.lines[0], 3);
    await suppliers.billed({ id: order.id });
    expect(await asked('erp_purchase_bill', order, 'clerk')).toMatchObject({ ok: false, status: 403 });
    expect(await tab('erp_purchase_receipt', order, 'clerk')).toHaveLength(1);
  });

  it('documents from before the update are filled in by the job, and the second time it writes nothing', async () => {
    const order = await suppliers.bought(desks(9));
    await suppliers.came(order.lines[0], 3);
    await suppliers.reversed(await suppliers.billed({ id: order.id }));
    await suppliers.billed({ id: order.id });
    await moving.draftGoods('purchase', { with: 'MILL', lines: [{ for: order.lines[0], quantity: 1 }] });
    const sold = await customers.ordered(desks(2));
    await customers.delivered(sold.lines[0], 2);
    await customers.billed({ id: sold.id });
    const before = await Promise.all(DOCUMENTS.map((object) => office.rows(`${object}_line`)));

    const engine = office.stack.kernel.getService<any>('objectql');
    for (const object of DOCUMENTS)
      await engine.update(`${object}_line`, { [/delivery|sales/.test(object) ? 'sales_order' : 'purchase_order']: null, document_status: null }, { multi: true, where: {}, context: { isSystem: true } });
    expect(await wrongOnTabsOfOrders(office.rows, DOCUMENTS)).not.toEqual([]);
    const job = async () => {
      await office.stack.kernel.getService<any>('job').trigger('erp_fill_in_orders');
      expect((await office.rows('sys_job_run', { job_name: 'erp_fill_in_orders' })).filter(({ status }) => status !== 'success')).toEqual([]);
      return Promise.all(DOCUMENTS.map((object) => office.rows(`${object}_line`)));
    };
    const filled = await job();
    const known = (all: Record<string, any>[][]) => all.map((lines) => Object.fromEntries(lines.map(({ updated_at: _at, updated_by: _by, ...line }) => [line.id, line])));
    expect(known(filled)).toEqual(known(before));
    expect(await job()).toEqual(filled);
  });
});
