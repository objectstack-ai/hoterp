import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { UNITS } from '../fixtures/stock-company';
import { FULL } from '../making/work-orders/jobs';
import { openReservingForWork, type ReservingForWork } from '../making/reserving/acts';
import { chooseDollars } from '../money/accounts-office';
import { ownerOf } from './bin';

const back = { ok: true };
const refused = (message: string) => ({ ok: false, status: expect.toBeOneOf([400, 409]), message: expect.stringContaining(message) });

/** Rule 25a of docs/stages/01/design.md: what is the same for the lines of all drafts. */
describe('The lines of any draft come back from the recycle bin', () => {
  let room: ReservingForWork;
  let owner: Awaited<ReturnType<typeof ownerOf>>;
  const engine = () => room.stack.kernel.getService<any>('objectql');
  beforeAll(async () => {
    room = await openReservingForWork();
    owner = await ownerOf(room);
    await chooseDollars(room as never);
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    for (const object of ['erp_customer_payment_line', 'erp_customer_payment', 'erp_supplier_payment_line', 'erp_supplier_payment', 'erp_maintenance_job_step', 'erp_maintenance_job_part', 'erp_maintenance_job', 'erp_equipment', 'erp_cost_entry_line', 'erp_cost_entry', 'erp_conversion_line', 'erp_conversion'])
      await engine().delete(object, { where: { id: { $ne: '' } }, multi: true, context: { isSystem: true } });
    await room.begin();
  });
  afterEach(() => engine().unregisterHooksByPackage('restored'));

  /** How often `object` is written while `work` runs. */
  const writes = async (object: string, work: () => Promise<unknown>) => {
    let times = 0;
    engine().registerHook('beforeUpdate', () => { times++; }, { object, packageId: 'restored' });
    await work();
    engine().unregisterHooksByPackage('restored');
    return times;
  };
  let made = 0;
  /** An item of its own, because items stay from one test to the next. Named by `code` in the orders of the test. */
  const make = async (code: string) => {
    const id = await owner.enter('erp_item', { code: `${code}${++made}`, name: code, base_unit: UNITS.piece, decimals: 0 });
    room.know(code, id);
    return id;
  };
  const orderOf = async (side: 'sales' | 'purchase', item = 'SCREW') => (await room.orders.confirmed(side, { with: side === 'sales' ? 'NORTH' : 'MILL', lines: [{ item, quantity: 100, price: 1 }] })).lines[0];
  const goodsOf = async (side: 'sales' | 'purchase') => {
    const { id, lines } = await room.orders.draftGoods(side, { with: side === 'sales' ? 'NORTH' : 'MILL', lines: [{ for: await orderOf(side), quantity: 1, unit: UNITS.box }] });
    return [id, lines[0]];
  };
  const movement = async (values: Record<string, unknown> = {}) => {
    const id = await owner.enter('erp_stock_movement', { movement_type: 'receipt', reason: 'found', to_warehouse: room.idOf('MAIN') });
    return [id, await owner.enter('erp_stock_movement_line', { stock_movement: id, item: room.idOf('SCREW'), quantity: 1, unit: UNITS.box, ...values })];
  };
  const conversion = async (item = room.idOf('SCREW'), unit: string = UNITS.box) => {
    const id = await owner.enter('erp_conversion', { warehouse: room.idOf('MAIN') });
    return [id, await owner.enter('erp_conversion_line', { conversion: id, side: 'in', item, quantity: 1, unit, share: 3 })];
  };
  const issue = async () => {
    await room.holds(FULL);
    const order = await room.released('DESK', 1);
    const id = await room.issues.draftIssue(order.id, { lines: [{ item: 'SCREW', quantity: 1, unit: UNITS.box }] } as never);
    return [id, (await room.rows('erp_material_issue_line', { material_issue: id }))[0].id, order.id];
  };
  const job = async () => {
    const [{ id: responsible }] = await room.rows('sys_user', { email: 'manager@example.com' });
    const equipment = await owner.enter('erp_equipment', { code: 'SAW', name: 'Saw', responsible });
    return owner.enter('erp_maintenance_job', { equipment, subject: 'It squeaks', kind: 'repair' });
  };
  const payment = async (party: 'customer' | 'supplier', code: string, kind: string) => {
    const [account] = await room.rows('erp_money_account');
    const money_account = account?.id ?? (await room.stack.seed('erp_money_account', [{ name: 'Bank', kind: 'bank', currency: 'USD' }]))[0].id;
    const id = await owner.enter(`erp_${party}_payment`, { [party]: room.idOf(code), kind, money_account, amount: 5 });
    return [id, await owner.enter(`erp_${party}_payment_line`, { [`${party}_payment`]: id, amount: 5 })];
  };
  /** The document and its line, whose unit is a box where it names one. */
  const DRAFTS: Record<string, () => Promise<string[]>> = {
    erp_stock_movement: () => movement(),
    erp_conversion: () => conversion(),
    erp_delivery: () => goodsOf('sales'),
    erp_purchase_receipt: () => goodsOf('purchase'),
    erp_material_issue: issue,
    erp_purchase_request: async () => {
      const id = await owner.enter('erp_purchase_request', {});
      return [id, await owner.enter('erp_purchase_request_line', { purchase_request: id, item: room.idOf('SCREW'), quantity: 1, unit: UNITS.box })];
    },
    erp_customer_payment: () => payment('customer', 'NORTH', 'received'),
    erp_supplier_payment: () => payment('supplier', 'MILL', 'paid'),
    erp_cost_entry: async () => {
      const [id, line] = await movement();
      expect(await room.press('erp_stock_movement', 'erp_post_movement', id, 'manager')).toMatchObject(back);
      const entry = await owner.enter('erp_cost_entry', { kind: 'set_cost' });
      // The owner holds no position, so may neither read nor enter the unit cost.
      return [entry, (await room.stack.seed('erp_cost_entry_line', [{ cost_entry: entry, movement_line: line, unit_cost: 1.25 }]))[0].id];
    },
  };

  it.each(Object.keys(DRAFTS))('%s is held while its line comes back', async (object) => {
    const [id, line] = await DRAFTS[object]();
    await owner.remove(`${object}_line`, line);
    expect(await writes(object, async () => expect(await owner.restore(`${object}_line`, line)).toMatchObject(back))).toBeGreaterThan(0);
    const restored = await room.rows(`${object}_line`, { [object.slice(4)]: id });
    expect(restored).toHaveLength(1);
    if (object === 'erp_cost_entry') expect(restored[0].unit_cost).toBe(1.25);
  });

  it.each(Object.keys(DRAFTS).filter((object) => !['erp_cost_entry', 'erp_customer_payment', 'erp_supplier_payment'].includes(object)))('a line of %s in a unit that its item has lost stays away', async (object) => {
    const [, line] = await DRAFTS[object]();
    expect((await owner.one(`${object}_line`, line)).unit).toBe(UNITS.box);
    await owner.remove(`${object}_line`, line);
    const [box] = await room.rows('erp_item_unit', { item: room.idOf('SCREW'), unit: UNITS.box });
    await engine().delete('erp_item_unit', { where: { id: box.id }, context: { isSystem: true } });
    expect(await owner.restore(`${object}_line`, line)).toMatchObject(refused('SCREW'));
    await room.stack.seed('erp_item_unit', [{ item: box.item, unit: box.unit, base_units_per_unit: box.base_units_per_unit }]);
    expect(await owner.restore(`${object}_line`, line)).toMatchObject(back);
  });

  it('a job is held while a step or a part comes back, and a part of a service stays away', async () => {
    const id = await job();
    const part = await make('HELP');
    const lines = [
      ['erp_maintenance_job_step', await owner.enter('erp_maintenance_job_step', { maintenance_job: id, what: 'Oil it' })],
      ['erp_maintenance_job_part', await owner.enter('erp_maintenance_job_part', { maintenance_job: id, item: part, quantity: 1 })],
    ];
    for (const [object, line] of lines) {
      await owner.remove(object, line);
      expect(await writes('erp_maintenance_job', async () => expect(await owner.restore(object, line)).toMatchObject(back)), object).toBeGreaterThan(0);
    }
    await owner.remove(...(lines[1] as [string, string]));
    await owner.change('erp_item', part, { kind: 'service' });
    expect(await owner.restore(...(lines[1] as [string, string]))).toMatchObject(refused('HELP'));
  });

  it('a whole movement and a whole issue whose item is a service by now, and an issue whose order is cancelled, stay away', async () => {
    const item = await make('HELP');
    const [id] = await movement({ item, unit: UNITS.piece });
    await owner.remove('erp_stock_movement', id);
    await owner.change('erp_item', item, { kind: 'service' });
    expect(await owner.restore('erp_stock_movement', id)).toMatchObject(refused('HELP'));
    expect([await owner.one('erp_stock_movement', id), await room.rows('erp_stock_movement_line', { stock_movement: id })]).toEqual([undefined, []]);
    await owner.change('erp_item', item, { kind: 'stock' });
    expect(await owner.restore('erp_stock_movement', id)).toMatchObject(back);

    const [draft, , order] = await issue();
    const hand = await make('HAND');
    expect(await room.issues.addIssueLine(draft, { item: 'HAND', quantity: 1 } as never)).toMatchObject(back);
    await owner.remove('erp_material_issue', draft);
    await owner.change('erp_item', hand, { kind: 'service' });
    expect(await owner.restore('erp_material_issue', draft)).toMatchObject(refused('HAND'));
    await owner.change('erp_item', hand, { kind: 'stock' });
    expect(await owner.restore('erp_material_issue', draft)).toMatchObject(back);
    await owner.remove('erp_material_issue', draft);
    expect(await owner.restore('erp_material_issue', draft)).toMatchObject(back);
    await owner.remove('erp_material_issue', draft);
    expect(await room.tryCancel(order)).toMatchObject(back);
    expect(await owner.restore('erp_material_issue', draft)).toMatchObject(refused('cancelled'));
    expect(await owner.one('erp_material_issue', draft)).toBeUndefined();
  });

  it('a whole conversion whose item is a service by now stays away, and a line that is back counts among the shares again', async () => {
    const item = await make('HELP');
    const [id, line] = await conversion(item, UNITS.piece);
    await owner.enter('erp_conversion_line', { conversion: id, side: 'in', item: room.idOf('SCREW'), quantity: 1, share: 1 });
    const shares = async () => Number((await owner.one('erp_conversion', id)).shares_together);
    await owner.remove('erp_conversion_line', line);
    expect(await shares()).toBe(1);
    expect(await owner.restore('erp_conversion_line', line)).toMatchObject(back);
    expect(await shares()).toBe(4);
    await owner.remove('erp_conversion', id);
    await owner.change('erp_item', item, { kind: 'service' });
    expect(await owner.restore('erp_conversion', id)).toMatchObject(refused('HELP'));
    expect([await owner.one('erp_conversion', id), await room.rows('erp_conversion_line', { conversion: id })]).toEqual([undefined, []]);
    await owner.change('erp_item', item, { kind: 'stock' });
    expect(await owner.restore('erp_conversion', id)).toMatchObject(back);
    expect([await shares(), (await room.rows('erp_conversion_line', { conversion: id })).length]).toEqual([4, 2]);
  });

  /** The line of a draft, by the field that names its document. */
  const LINES: Record<string, [document: string, field: string, make: () => Promise<string>]> = {
    erp_stock_movement_line: ['erp_stock_movement', 'stock_movement', async () => (await movement())[0]],
    erp_material_issue_line: ['erp_material_issue', 'material_issue', async () => (await issue())[0]],
    erp_purchase_request_line: ['erp_purchase_request', 'purchase_request', () => owner.enter('erp_purchase_request', {})],
    erp_sales_order_line: ['erp_sales_order', 'sales_order', () => owner.enter('erp_sales_order', { customer: room.idOf('NORTH') })],
    erp_purchase_order_line: ['erp_purchase_order', 'purchase_order', () => owner.enter('erp_purchase_order', { supplier: room.idOf('MILL') })],
    erp_stock_count_line: ['erp_stock_count', 'stocktake', () => owner.enter('erp_stock_count', { warehouse: room.idOf('MAIN') })],
    erp_maintenance_job_part: ['erp_maintenance_job', 'maintenance_job', job],
    erp_work_order_material: ['erp_work_order', 'work_order', async () => (await room.stack.seed('erp_work_order', [{ product: room.idOf('DESK'), quantity: 1 }]))[0].id],
  };
  it.each(Object.keys(LINES))('%s whose item is deleted by now stays away, by itself and with its document, until the item is back', async (object) => {
    const [document, field, enter] = LINES[object];
    const [id, item] = [await enter(), await make('GONE')];
    const quantity = object === 'erp_stock_count_line' ? {} : { [object === 'erp_work_order_material' ? 'base_quantity' : 'quantity']: 1 };
    const line = await owner.enter(object, { [field]: id, item, ...quantity });
    // A job is part of the history of its machine and cannot be deleted.
    for (const [what, record] of document === 'erp_maintenance_job' ? [[object, line]] : [[object, line], [document, id]]) {
      await owner.remove(what, record);
      await owner.remove('erp_item', item);
      expect(await owner.restore(what, record), what).toMatchObject(refused('has been deleted, so nothing comes back. Restore the item first.'));
      expect([await owner.one(document, id), await owner.one(object, line)], what).toEqual([what === document ? undefined : expect.anything(), undefined]);
      expect(await owner.restore('erp_item', item)).toMatchObject(back);
      expect(await owner.restore(what, record), what).toMatchObject(back);
      expect(await owner.one(object, line), what).toMatchObject({ item });
    }
  });

  it.each(['erp_stock_movement', 'erp_conversion', 'erp_material_issue'])('a whole %s has the base quantity of what its unit holds by now', async (object) => {
    const [id, line] = await DRAFTS[object]();
    const [box] = await room.rows('erp_item_unit', { item: room.idOf('SCREW'), unit: UNITS.box });
    const holds = Number(box.base_units_per_unit);
    const base = async () => {
      const { base_units_per_unit, base_quantity } = await owner.one(`${object}_line`, line);
      return [base_units_per_unit, base_quantity].map(Number);
    };
    expect(await base()).toEqual([holds, holds]);
    await owner.remove(object, id);
    await room.write('erp_item_unit', { id: box.id, base_units_per_unit: holds + 50 });
    try {
      expect(await owner.restore(object, id)).toMatchObject(back);
      expect(await base()).toEqual([holds + 50, holds + 50]);
    } finally {
      await room.write('erp_item_unit', { id: box.id, base_units_per_unit: holds });
    }
  });

  it.each([
    ['one that rounds to the same quantity', 1, 1.01, 1.04, { base_units_per_unit: 1.04, base_quantity: 1 }],
    ['one that gives no whole number', 0, 10, 2.5, { base_units_per_unit: null, base_quantity: null }],
  ])('a whole movement whose box holds something else by now: %s', async (_, decimals, before, by_now, says) => {
    const item = await owner.enter('erp_item', { code: `BOXED${++made}`, name: 'Boxed', base_unit: UNITS.piece, decimals });
    const box = await owner.enter('erp_item_unit', { item, unit: UNITS.box, base_units_per_unit: before });
    const [id, line] = await movement({ item });
    await owner.remove('erp_stock_movement', id);
    await owner.change('erp_item_unit', box, { base_units_per_unit: by_now });
    expect(await owner.restore('erp_stock_movement', id)).toMatchObject(back);
    const { base_units_per_unit, base_quantity } = await owner.one('erp_stock_movement_line', line);
    const number = (value: unknown) => (value == null ? null : Number(value));
    expect({ base_units_per_unit: number(base_units_per_unit), base_quantity: number(base_quantity) }).toEqual(says);
  });

  it('a whole issue has the unit in which its item is counted by now', async () => {
    const item = await make('HANDLE');
    const [id] = await issue();
    expect(await room.issues.addIssueLine(id, { item: 'HANDLE', quantity: 1 } as never)).toMatchObject(back);
    const [line] = await room.rows('erp_material_issue_line', { material_issue: id, item });
    await owner.remove('erp_material_issue', id);
    await owner.change('erp_item', item, { base_unit: UNITS.box });
    await owner.enter('erp_item_unit', { item, unit: UNITS.piece, base_units_per_unit: 5 });
    expect(await owner.restore('erp_material_issue', id)).toMatchObject(back);
    expect(await owner.one('erp_material_issue_line', line.id)).toMatchObject({ base_unit: UNITS.box, base_units_per_unit: 5, base_quantity: 5 });
  });

  it('a purchase order line for a request that is closed by now stays away, and so does the whole order', async () => {
    const request = await owner.enter('erp_purchase_request', {});
    const asked = await owner.enter('erp_purchase_request_line', { purchase_request: request, item: room.idOf('DESK'), quantity: 10 });
    const status = (is: string) => engine().update('erp_purchase_request', { id: request, status: is }, { context: { isSystem: true } });
    await status('submitted');
    const { id, lines } = await room.orders.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: 1, purchase_request_line: asked } as never] });
    for (const [object, one] of [['erp_purchase_order_line', lines[0]], ['erp_purchase_order', id]]) {
      await owner.remove(object, one);
      await status('closed');
      expect(await owner.restore(object, one)).toMatchObject(refused('is closed, so nothing is ordered for it any more'));
      expect(await owner.one(object, one)).toBeUndefined();
      await status('submitted');
      expect(await owner.restore(object, one)).toMatchObject(back);
    }
  });

  it.each(['erp_stock_movement', 'erp_purchase_request'])('a line of %s in the unit that was the base unit stays away', async (object) => {
    const item = await make('OLD');
    const id = object === 'erp_stock_movement' ? (await movement({ item, unit: UNITS.piece }))[1] : await owner.enter('erp_purchase_request_line', { purchase_request: await owner.enter('erp_purchase_request', {}), item, quantity: 1, unit: UNITS.piece });
    await owner.remove(`${object}_line`, id);
    await owner.change('erp_item', item, { base_unit: UNITS.box });
    expect(await owner.restore(`${object}_line`, id)).toMatchObject(refused('OLD'));
  });

  it('a line in the unit that was the base unit stays away, and every line of a whole order has the base unit of today', async () => {
    const [first, second] = [await make('ONE'), await make('TWO')];
    const { id, lines: [inPieces] } = await room.orders.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'ONE', quantity: 1, price: 1, unit: UNITS.piece }] });
    const line = async (item: string) => (await room.orders.addOrderLine('sales', id, { item, unit: UNITS.box, quantity: 1, price: 1 })).data.record.id;
    await owner.remove('erp_sales_order_line', inPieces);
    const [, moved] = await movement({ item: first, unit: UNITS.piece });
    await owner.remove('erp_stock_movement_line', moved);
    await owner.change('erp_item', first, { base_unit: UNITS.box });
    expect(await owner.restore('erp_sales_order_line', inPieces)).toMatchObject(refused('ONE'));
    expect(await owner.restore('erp_stock_movement_line', moved)).toMatchObject(refused('ONE'));

    const box = await owner.enter('erp_item_unit', { item: second, unit: UNITS.box, base_units_per_unit: 10 });
    await line('ONE');
    const last = await line('TWO');
    await owner.remove('erp_sales_order', id);
    await owner.remove('erp_item_unit', box);
    await owner.change('erp_item', second, { base_unit: UNITS.box });
    expect(await owner.restore('erp_sales_order', id)).toMatchObject(back);
    expect((await owner.one('erp_sales_order_line', last)).base_unit).toBe(UNITS.box);
    expect(await room.press('erp_sales_order', 'erp_confirm_sales_order', id, 'sales')).toMatchObject(back);
  });

  it.each([['sales', 'NORTH'], ['purchase', 'MILL']] as const)('the totals of a whole order of %s are worked out once, however many lines it has', async (side, one) => {
    const object = `erp_${side}_order`;
    const restoring = async (count: number) => {
      const { id } = await room.orders.draftOrder(side, { with: one, lines: Array.from({ length: count }, () => ({ item: 'DESK', quantity: 1, price: 1 })) });
      await owner.remove(object, id);
      const times = await writes(object, async () => expect(await owner.restore(object, id)).toMatchObject(back));
      expect(Number((await owner.one(object, id)).total)).toBe(count);
      return times;
    };
    expect(await restoring(6)).toBe(await restoring(2));
  });

  it('what was reserved for a material is free when it comes back', async () => {
    await room.ahead(null);
    await room.holds({ LEG: 40 });
    const [first, second] = [await room.released('DESK', 10), await room.draft('DESK', 10)];
    expect(await room.at(first.id, 'LEG')).toBe(40);
    await room.reopen(first.id);
    const { id } = await room.material(first.id, 'LEG');
    await owner.remove('erp_work_order_material', id);
    await room.release(second.id);
    expect(await room.at(second.id, 'LEG')).toBe(40);
    expect(await owner.restore('erp_work_order_material', id)).toMatchObject(back);
    expect([await room.at(first.id, 'LEG'), await room.free('LEG')]).toEqual([0, 0]);
    await room.release(first.id);
    expect([await room.at(first.id, 'LEG'), await room.free('LEG')]).toEqual([0, 0]);
    await room.workAddsUp();
  });

  it('an operation whose inspection plan is inactive by now stays away', async () => {
    const { id } = await room.draft('DESK', 1);
    const { id: step } = await room.operation(id, 10);
    const [{ id: responsible }] = await room.rows('sys_user', { email: 'manager@example.com' });
    const plan = await owner.enter('erp_inspection_plan', { name: 'Look', responsible });
    await room.write('erp_work_order_operation', { id: step, plan });
    await owner.remove('erp_work_order_operation', step);
    await owner.change('erp_inspection_plan', plan, { active: false });
    expect(await owner.restore('erp_work_order_operation', step)).toMatchObject(refused('Look'));
    await owner.change('erp_inspection_plan', plan, { active: true });
    expect(await owner.restore('erp_work_order_operation', step)).toMatchObject(back);
  });
});
