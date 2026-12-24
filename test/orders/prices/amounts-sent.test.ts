import { definePermissionSet } from '@objectstack/spec/security';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import config from '../../fixtures/config';
import type { Role } from '../../fixtures/stock-company';
import type { Answer } from '../../kit/app';
import { openOrderroom } from '../orderroom';

// Rule 27: the server works out amounts and totals. A page may send its own: that of 19.0.0 sends a total of zero for whoever is not shown the
// amounts (objectstack-ai/objectstack#44800). None of HotERP's roles changes an order without seeing its prices, so the test adds the set that a
// customer could make.

const SIDES = [
  { side: 'sales', order: 'erp_sales_order', party: 'customer', by: 'sales', with: 'NORTH' },
  { side: 'purchase', order: 'erp_purchase_order', party: 'supplier', by: 'purchasing', with: 'MILL' },
] as const;
const enter = { allowRead: true, allowCreate: true, allowEdit: true, allowDelete: true };
const read = { allowRead: true };
const seesNoPrice = definePermissionSet({
  name: 'test_orders_without_prices',
  label: 'Orders Without Prices',
  objects: {
    erp_sales_order: enter,
    erp_sales_order_line: enter,
    erp_purchase_order: enter,
    erp_purchase_order_line: enter,
    erp_item: read,
    erp_item_unit: read,
    erp_warehouse: read,
    erp_customer: read,
    erp_supplier: read,
    erp_customer_address: read,
  },
});
const SEES_NOTHING = 'seesNoPrice' as Role;

let room: Awaited<ReturnType<typeof openOrderroom>>;
beforeAll(async () => {
  room = await openOrderroom({ ...config, permissions: [...config.permissions!, seesNoPrice] } as typeof config);
  const email = 'without-prices@example.com';
  room.tokens[SEES_NOTHING] = await room.stack.signUp(email);
  const [user] = await room.stack.rows('sys_user', { email });
  await room.stack.seed('sys_user_permission_set', [{ user_id: user.id, permission_set: seesNoPrice.name }]);
});
afterAll(() => room?.close());
beforeEach(() => room.empty());

describe.each(SIDES)('Amounts that are sent along with a $side order', ({ side, order, party, by, with: partner }) => {
  const field = order.slice(4);
  const draft = () => room.draftOrder(side, { with: partner, lines: [{ item: 'DESK', quantity: 2, price: 100, discount: 10 }] });
  /** The total, then quantity, price, discount and amount of each line. */
  const stored = async (id: string) => {
    const lines = await room.rows(`${order}_line`, { [field]: id });
    const [{ total }] = await room.rows(order, { id });
    return [Number(total), ...lines.map(({ quantity, price, discount, amount }) => [quantity, price, discount, amount].map(Number))];
  };
  /** Every way to change the order and its line at once or one by one: the interface, the save of a page, and the import. */
  const ways = (id: string, line: string, as: Role, ofOrder: object, ofLine: object): (() => Promise<Answer>)[] => {
    const change = (object: string, record: string, data: object) => ({ object, action: 'update', id: record, data });
    const load = async (object: string, row: object) => {
      const answer = await room.call(as, 'POST', `/data/${object}/import`, { format: 'json', rows: [row], writeMode: 'update', matchFields: ['id'] });
      return answer.ok ? { ...answer, ok: answer.data.results[0].ok, code: answer.data.results[0].code } : answer;
    };
    return [
      () => room.call(as, 'PATCH', `/data/${order}/${id}`, ofOrder),
      () => room.call(as, 'PATCH', `/data/${order}_line/${line}`, ofLine),
      () => room.call(as, 'POST', '/batch', { atomic: true, operations: [change(order, id, ofOrder), change(`${order}_line`, line, ofLine)] }),
      () => room.call(as, 'POST', '/batch', { atomic: true, operations: [change(`${order}_line`, line, ofLine), change(order, id, ofOrder)] }),
      () => load(order, { id, ...ofOrder }),
      () => load(`${order}_line`, { id: line, ...ofLine }),
    ];
  };

  it('are not taken from who sees them: only the server works them out', async () => {
    const { id, lines: [line] } = await draft();
    for (const way of ways(id, line, by, { total: 0 }, { quantity: 3, amount: 0 })) expect(await way()).toMatchObject({ ok: true });
    expect(await stored(id)).toEqual([270, [3, 100, 10, 270]]);

    const made = await room.create(by, order, { [party]: room.idOf(partner), currency: 'USD', total: 999 });
    expect(await room.addOrderLine(side, made.id, { item: 'DESK', quantity: 1, price: 5, amount: 777 })).toMatchObject({ ok: true });
    expect(await stored(made.id)).toEqual([5, [1, 5, 0, 5]]);
  });

  it('are refused from who does not see them, and nothing is changed', async () => {
    const { id, lines: [line] } = await draft();
    for (const [ofOrder, ofLine] of [[{ total: 0 }, { quantity: 3, amount: 0 }], [{ total: 0 }, { quantity: 3, price: 0 }], [{ total: 0 }, { discount: 0 }]])
      for (const way of ways(id, line, SEES_NOTHING, ofOrder, ofLine)) expect(await way()).toMatchObject({ ok: false, code: 'PERMISSION_DENIED' });
    expect(await room.call(SEES_NOTHING, 'PATCH', `/data/${order}_line/${line}`, { price: null })).toMatchObject({ ok: false, code: 'PERMISSION_DENIED' });
    const values = { [party]: room.idOf(partner), currency: 'USD', total: 999 };
    expect(await room.call(SEES_NOTHING, 'POST', `/data/${order}`, values)).toMatchObject({ ok: false, code: 'PERMISSION_DENIED' });
    expect(await stored(id)).toEqual([180, [2, 100, 10, 180]]);
  });

  it('are right after somebody who does not see them changes a quantity, and the price and the discount stay', async () => {
    const { id, lines: [line] } = await draft();
    expect(await room.call(SEES_NOTHING, 'PATCH', `/data/${order}_line/${line}`, { quantity: 3 })).toMatchObject({ ok: true });
    expect(await stored(id)).toEqual([270, [3, 100, 10, 270]]);
    const operations = [{ object: order, action: 'update', id, data: { order_date: '2026-12-01' } }, { object: `${order}_line`, action: 'update', id: line, data: { quantity: 4 } }];
    expect(await room.call(SEES_NOTHING, 'POST', '/batch', { atomic: true, operations })).toMatchObject({ ok: true });
    expect(await stored(id)).toEqual([360, [4, 100, 10, 360]]);
  });
});
