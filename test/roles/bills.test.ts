import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openBilling } from '../money/bills/acts';
import { withAdministrators, type Person } from './orders-people';

/** EX-03-165 of docs/stages/03/examples.md, the second part of the role table, as far as it is about bills to customers. Its other rows are about orders, customers and settings. */
describe('EX-03-165 whoever administers the installation, with no position', () => {
  const open = async () => withAdministrators(await openBilling());
  let office: Awaited<ReturnType<typeof open>>;
  let order: { id: string; lines: string[] };
  let bill: { id: string };
  let draft: { id: string };
  beforeAll(async () => {
    office = await open();
    await office.empty();
    order = await office.ordered({ lines: [{ item: 'DESK', quantity: 10, price: 1357.91 }] });
    await office.delivered(order.lines[0], 2);
    bill = await office.billed(order);
    await office.delivered(order.lines[0], 3);
    [draft] = await office.made(office.bill(order));
  });
  afterAll(() => office?.close());
  const installer = 'installer' as Person;
  const read = async (path: string) => {
    const answer = await office.ask(installer, 'GET', path);
    return { ok: answer.ok, record: answer.data?.record ?? answer.data };
  };

  it("reads a customer's bill and its total", async () => {
    const { ok, record } = await read(`erp_sales_bill/${bill.id}`);
    expect(ok).toBe(true);
    expect(Number(record.total)).toBe(2715.82);
  });

  it('reads the order, and no price on it', async () => {
    const { ok, record } = await read(`erp_sales_order_line/${order.lines[0]}`);
    expect(ok).toBe(true);
    expect(Number(record.quantity)).toBe(10);
    expect(record).not.toHaveProperty('price');
    const answer = await office.words(installer, 'GET', `/data/erp_sales_order_line/${order.lines[0]}`);
    expect(answer.text).not.toMatch(/1,?357\.91/);
  });

  it('neither posts a bill nor reverses one', async () => {
    const owes = await office.rows('erp_receivable_entry');
    for (const answer of [await office.postBill(draft, office.as(installer)), await office.reverseBill(bill, undefined, office.as(installer))]) expect(answer).toMatchObject({ ok: false, status: 403 });
    expect([(await office.head(draft)).status, (await office.head(bill)).status]).toEqual(['draft', 'posted']);
    expect(await office.rows('erp_receivable_entry')).toEqual(owes);
  });
});
