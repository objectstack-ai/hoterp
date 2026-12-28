import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../../../objectstack.config';
import { day } from '../../fixtures/stock-company';
import { openOrderroom } from '../orderroom';

/**
 * What the demo company buys and sells, all of it, as docs/stages/02/design.md, *Demo data*, asks for it. That its parts are what the buttons write is seen
 * in test/mixed/demo.test.ts (what is done), test/orders/confirming/demo.test.ts (every confirmed order) and test/orders/returns/demo.test.ts (the return).
 */
describe('Maple Lane Furniture buys and sells', () => {
  const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
  let room: Awaited<ReturnType<typeof openOrderroom>>;
  type Row = Record<string, any>;
  const [sales, purchases]: { orders: Row[]; lines: Row[] }[] = [{ orders: [], lines: [] }, { orders: [], lines: [] }];
  beforeAll(async () => {
    room = await openOrderroom({ ...config, data: [staff, ...config.data!] } as typeof config);
    for (const [object, code] of [['erp_item', 'code'], ['erp_warehouse', 'code'], ['erp_batch', 'batch_number']]) for (const row of await room.rows(object)) room.know(row[code], row.id);
    for (const [side, object] of [[sales, 'erp_sales_order'], [purchases, 'erp_purchase_order']] as const)
      Object.assign(side, { orders: await room.rows(object), lines: await room.rows(`${object}_line`) });
  });
  afterAll(() => room?.close());
  const linesOf = ({ lines }: typeof sales, field: string, id: string) => lines.filter((line) => line[field] === id);

  it('on 28 sales orders and 25 purchase orders in every state', () => {
    const states = ({ orders }: typeof sales) => [...new Set(orders.map(({ status, delivered }) => `${status}, ${delivered}`))].sort();
    // Two of the sales are for big desks. Four of the purchases are work outside, and two are legs for the big desks, two are walnut panels, and one is knobs that all went back.
    expect([sales.orders.length, purchases.orders.length]).toEqual([28, 25]);
    expect(states(sales)).toEqual(['cancelled, nothing', 'closed, nothing', 'closed, partly', 'confirmed, all', 'confirmed, nothing', 'confirmed, partly', 'draft, nothing']);
    // Four panels that went back are to come again.
    expect(states(purchases)).toEqual(['cancelled, nothing', 'closed, nothing', 'confirmed, all', 'confirmed, nothing', 'confirmed, partly', 'draft, nothing']);
    // One was confirmed and is open again to be changed.
    expect(sales.orders.filter(({ status, first_confirmed_at }) => status === 'draft' && first_confirmed_at != null)).toHaveLength(1);
  });

  it('delivers in parts, takes goods back with and without a replacement, and buys for an order that waits', async () => {
    const deliveries = await room.rows('erp_delivery', { status: 'posted' });
    const moved = (await room.rows('erp_delivery_line')).map((line) => ({ ...line, delivery: deliveries.find(({ id }) => id === line.delivery) }) as Row).filter(({ delivery }) => delivery);
    const parts = (line: Row) => moved.filter(({ order_line, delivery }) => order_line === line.id && delivery.kind === 'delivery').length;
    expect(sales.lines.filter((line) => parts(line) > 1).length).toBeGreaterThan(0);
    expect(new Set(moved.filter(({ delivery }) => delivery.kind === 'return').map(({ replacement_wanted }) => Boolean(replacement_wanted)))).toEqual(new Set([true, false]));
    const returns = (await room.rows('erp_warehouse')).find(({ code }) => code === 'RETURNS')!;
    expect(deliveries.filter(({ kind }) => kind === 'return').every(({ warehouse }) => warehouse === returns.id)).toBe(true);
    const waiting = purchases.lines.filter(({ open_quantity, sales_order_line }) => Number(open_quantity) > 0 && sales_order_line != null)
      .map(({ sales_order_line }) => sales.lines.find(({ id }) => id === sales_order_line)!);
    expect(waiting.map(({ open_quantity, reserved_quantity }) => Number(open_quantity) > Number(reserved_quantity))).toEqual([true]);
  });

  it('has something late and something due, and nothing that has waited for long', () => {
    for (const [side, due] of [[sales, 'promised_on'], [purchases, 'expected_on']] as const) {
      const days = side.lines.filter((line) => Number(line.open_quantity) > 0 && line[due] != null).map((line) => String(line[due]).slice(0, 10)).sort();
      expect(days.filter((date) => date < day()).length, `late: ${due}`).toBeGreaterThan(0);
      expect(days[0] >= day(-7), `${days[0]} is not long ago`).toBe(true);
      expect(days.filter((date) => date >= day() && date <= day(7)).length, `soon: ${due}`).toBeGreaterThan(0);
    }
    // Promised for today, so that the week always has something, on a Sunday too.
    expect(sales.lines.filter((line) => Number(line.open_quantity) > 0 && String(line.promised_on).slice(0, 10) === day())).not.toEqual([]);
  });

  it('adds up: orders, documents, ledger and stock', async () => {
    await room.ordersAddUp();
    await room.addsUp();
    const numberOf = { erp_delivery: 'delivery_number', erp_purchase_receipt: 'receipt_number' } as Record<string, string>;
    for (const { source_object, source_record, source_document_number } of await room.ledger()) {
      if (!numberOf[source_object]) continue;
      expect((await room.rows(source_object, { id: source_record }))[0][numberOf[source_object]]).toBe(source_document_number);
    }
    // What is reserved of an item in a warehouse is there. Only the glue is reserved beyond stock, since a batch of it expired.
    const usable = new Map<string, number>();
    const expired = new Set((await room.rows('erp_batch')).filter(({ expires_on }) => String(expires_on).slice(0, 10) < day()).map(({ id }) => id));
    for (const { item, warehouse, batch, on_hand } of await room.rows('erp_stock_balance')) if (!expired.has(batch)) usable.set(`${item} ${warehouse}`, (usable.get(`${item} ${warehouse}`) ?? 0) + Number(on_hand));
    const reserved = new Map<string, number>();
    for (const { item, warehouse, reserved_quantity } of sales.lines) if (Number(reserved_quantity)) reserved.set(`${item} ${warehouse}`, (reserved.get(`${item} ${warehouse}`) ?? 0) + Number(reserved_quantity));
    expect([...reserved].filter(([place, quantity]) => quantity > (usable.get(place) ?? 0)).map(([place]) => room.codeOf(place.split(' ')[0]))).toEqual(['GLU-WOOD']);
  });

  it('keeps the numbers of its lines, and every order says where it goes', () => {
    for (const { id, last_line_number, delivery_address } of sales.orders) {
      expect(linesOf(sales, 'sales_order', id).map(({ line_number }) => line_number).sort((a, b) => a - b)).toEqual(Array.from({ length: Number(last_line_number) }, (_, i) => i + 1));
      expect(delivery_address).toBeTruthy();
    }
  });
});
