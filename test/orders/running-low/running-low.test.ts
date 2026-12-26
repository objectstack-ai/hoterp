import assert from 'node:assert/strict';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, UNITS } from '../../fixtures/stock-company';
import { openOrderroom, type OrderOf } from '../orderroom';

/** Rules 47 and 48 of docs/stages/02/design.md. */
const openWithCheck = async () => {
  process.env.OS_AUTOMATION_SCHEDULED_WORK_ENABLED = 'true'; // without it no job runs; the deployment files set it
  const room = await openOrderroom();
  const { kernel } = room.stack;
  const forget = (object: string) => kernel.getService<any>('objectql').delete(object, { where: { id: { $ne: null } }, multi: true, context: { isSystem: true } });
  const change = async (object: string, code: string, values: Record<string, unknown>) => {
    const answer = await room.call('masterData', 'PATCH', `/data/${object}/${room.idOf(code)}`, values);
    assert.ok(answer.ok, answer.message);
  };
  return {
    ...room,
    change,
    level: async (item: string, minimum: number, target: number, warehouse = 'MAIN'): Promise<string> =>
      (await room.create('manager', 'erp_reorder_level', { item: room.idOf(item), warehouse: room.idOf(warehouse), minimum, target })).id,
    /** What the check at the full hour finds. */
    async checked(level: string) {
      await kernel.getService<any>('job').trigger('erp_check_reorder_levels');
      const runs = await room.rows('sys_job_run', { job_name: 'erp_check_reorder_levels' });
      expect(runs.filter(({ status }) => status !== 'success')).toEqual([]);
      const { data } = await room.call('manager', 'GET', `/data/erp_reorder_level/${level}`);
      const { is_low, usable_quantity: usable, projected_quantity: projected, suggested_quantity: suggested } = data.record;
      return { is_low, usable, projected, suggested };
    },
    async press(side: 'sales' | 'purchase', action: 'confirm' | 'reopen' | 'close', order: string) {
      const answer = await room.press(`erp_${side}_order`, `erp_${action}_${side}_order`, order, side === 'sales' ? 'sales' : 'purchasing');
      assert.ok(answer.ok, answer.message);
    },
    async confirmed(side: 'sales' | 'purchase', order: OrderOf) {
      const saved = await room.draftOrder(side, order);
      await this.press(side, 'confirm', saved.id);
      return saved;
    },
    /** Presses *Order* on ticked levels, as a buyer. */
    order: (levels: string[], supplier?: string) =>
      room.pressTicked('erp_reorder_level', 'erp_order_low_stock', levels, 'purchasing', supplier ? { supplier: room.idOf(supplier) } : {}),
    /** Every purchase order as a buyer reads it: supplier, and item, warehouse, quantity and unit of its lines. */
    async bought() {
      const orders = (await room.rows('erp_purchase_order')).sort((a, b) => (a.order_number < b.order_number ? -1 : 1));
      const lines = (await room.rows('erp_purchase_order_line')).sort((a, b) => a.line_number - b.line_number);
      return orders.map(({ id, supplier }) => [
        room.codeOf(supplier),
        ...lines.filter(({ purchase_order }) => purchase_order === id).map(({ item, warehouse, quantity, unit }) => [room.codeOf(item), room.codeOf(warehouse), Number(quantity), unit]),
      ]);
    },
    async empty() {
      for (const object of ['erp_low_stock_notice', 'erp_reorder_level', 'sys_inbox_message']) await forget(object);
      await room.empty();
      for (const item of ['DESK', 'SCREW', 'OIL', 'GLUE']) await change('erp_item', item, { preferred_supplier: null, active: true });
      await change('erp_warehouse', 'SHOP', { active: true });
      for (const supplier of ['MILL', 'PAINTCO']) await change('erp_supplier', supplier, { active: true });
    },
  };
};

let room: Awaited<ReturnType<typeof openWithCheck>>;
beforeAll(async () => {
  room = await openWithCheck();
});
afterAll(() => room?.close());
beforeEach(() => room.empty());
afterEach(async () => {
  await room.addsUp();
  await room.ordersAddUp();
});

/** MAIN holds 90 SCREW, and MILL is their preferred supplier. */
const screws = async (minimum: number, target: number) => {
  await room.receive('MAIN', [{ item: 'SCREW', quantity: 90 }]);
  await room.change('erp_item', 'SCREW', { preferred_supplier: room.idOf('MILL') });
  return room.level('SCREW', minimum, target);
};
const numbers = async () => (await room.rows('erp_purchase_order')).map(({ order_number }) => order_number).sort();

describe('What runs low counts orders', () => {
  it('EX-02-90: a sales order takes off what is still to go, until it is closed', async () => {
    const level = await screws(50, 200);
    const low = { is_low: true, usable: 90, projected: 40, suggested: 160 };
    const { id } = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'SCREW', quantity: 50 }] });
    expect(await room.checked(level)).toEqual(low);
    await room.press('sales', 'reopen', id);
    expect(await room.checked(level)).toEqual(low);
    await room.press('sales', 'close', id);
    expect(await room.checked(level)).toEqual({ is_low: false, usable: 90, projected: 90, suggested: null });
  });

  it('EX-02-94: orders on both sides', async () => {
    const level = await screws(100, 400);
    await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 1, unit: UNITS.box }] });
    await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'SCREW', quantity: 150 }] });
    expect(await room.checked(level)).toEqual({ is_low: false, usable: 90, projected: 140, suggested: null });
    await room.confirmed('sales', { with: 'SOUTH', lines: [{ item: 'SCREW', quantity: 80 }] });
    expect(await room.checked(level)).toEqual({ is_low: true, usable: 90, projected: 60, suggested: 340 });
  });

  it('counts each warehouse for itself, and drafts not at all', async () => {
    const level = await screws(100, 400);
    await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 500, warehouse: 'SHOP' }, { item: 'DESK', quantity: 500 }] });
    await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 500 }] });
    await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'SCREW', quantity: 50 }] });
    expect(await room.checked(level)).toEqual({ is_low: true, usable: 90, projected: 90, suggested: 310 });
  });

  it('says in the notice what is projected beside what can be used', async () => {
    const level = await screws(50, 200);
    await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'SCREW', quantity: 50 }] });
    await room.checked(level);
    expect((await room.rows('sys_inbox_message')).map(({ body_md }) => body_md)).toEqual([
      'Usable: 90. Projected: 40. Minimum: 50. To order: 160, up to the target of 200.',
    ]);
  });

  it('forgets what was projected when the level is moved to another item', async () => {
    const level = await screws(100, 400);
    expect(await room.checked(level)).toMatchObject({ projected: 90 });
    expect(await room.call('manager', 'PATCH', `/data/erp_reorder_level/${level}`, { item: room.idOf('DESK') })).toMatchObject({ ok: true });
    expect((await room.rows('erp_reorder_level', { id: level }))[0]).toMatchObject({ projected_quantity: null, suggested_quantity: null });
  });
});

describe('Order on reorder levels', () => {
  it('EX-02-75: orders up to the target, and nothing on the second press', async () => {
    const level = await screws(100, 400);
    await room.create('purchasing', 'erp_supplier_item', { item: room.idOf('SCREW'), supplier: room.idOf('MILL'), unit: UNITS.piece, supplier_code: 'M-7' });
    const first = await room.order([level]);
    const [number] = await numbers();
    expect(first).toMatchObject({ ok: true, data: { made: [{ order: number, supplier: 'Mill', lines: '1' }] } });
    expect(await room.bought()).toEqual([['MILL', ['SCREW', 'MAIN', 310, UNITS.piece]]]);
    expect(await room.rows('erp_purchase_order_line')).toMatchObject([{ supplier_code: 'M-7' }]);

    expect(await room.order([level])).toMatchObject({ ok: false, status: 409, code: 'NOTHING_TO_ORDER', message: `These drafts already ask for SCREW @ MAIN: ${number}.\nNothing was ordered.` });
    expect(await numbers()).toEqual([number]);
    expect(await room.checked(level)).toEqual({ is_low: true, usable: 90, projected: 90, suggested: 310 });

    const [{ id }] = await room.rows('erp_purchase_order');
    await room.press('purchase', 'confirm', id);
    expect(await room.checked(level)).toEqual({ is_low: false, usable: 90, projected: 400, suggested: null });
  });

  it('EX-02-79, the second case: a draft made by hand is taken off', async () => {
    const level = await screws(200, 400);
    await room.draftOrder('purchase', { with: 'PAINTCO', lines: [{ item: 'SCREW', quantity: 100 }] });
    expect(await room.checked(level)).toEqual({ is_low: true, usable: 90, projected: 90, suggested: 310 });
    expect(await room.order([level])).toMatchObject({ ok: true });
    expect(await room.bought()).toEqual([['PAINTCO', ['SCREW', 'MAIN', 100, UNITS.piece]], ['MILL', ['SCREW', 'MAIN', 210, UNITS.piece]]]);
  });

  it('EX-02-82: what is confirmed since the last check counts at once', async () => {
    const level = await screws(100, 400);
    await room.checked(level);
    await room.order([level]);
    const [{ id }] = await room.rows('erp_purchase_order');
    await room.press('purchase', 'confirm', id);
    expect(await room.order([level])).toMatchObject({ ok: false, code: 'NOTHING_TO_ORDER', message: 'Not low, so there is nothing to order: SCREW @ MAIN.\nNothing was ordered.' });
    expect(await room.bought()).toEqual([['MILL', ['SCREW', 'MAIN', 310, UNITS.piece]]]);
  });

  it('makes one draft for each supplier, or one for the supplier that is chosen', async () => {
    const levels = [await screws(100, 400), await room.level('SCREW', 10, 50, 'SHOP'), await room.level('DESK', 2, 5), await room.level('OIL', 0.7, 1.25)];
    await room.change('erp_item', 'DESK', { preferred_supplier: room.idOf('MILL') });
    await room.change('erp_item', 'OIL', { preferred_supplier: room.idOf('PAINTCO') });
    const mill = ['MILL', ['DESK', 'MAIN', 5, UNITS.piece], ['SCREW', 'MAIN', 310, UNITS.piece], ['SCREW', 'SHOP', 50, UNITS.piece]];
    expect((await room.order(levels)).data.made.map(({ supplier, lines }: any) => [supplier, lines])).toEqual([['Mill', '3'], ['Paintco', '1']]);
    expect(await room.bought()).toEqual([mill, ['PAINTCO', ['OIL', 'MAIN', 1.25, UNITS.litre]]]);
    for (const { id } of await room.rows('erp_purchase_order')) await room.call('purchasing', 'DELETE', `/data/erp_purchase_order/${id}`);
    expect(await room.order(levels, 'PAINTCO')).toMatchObject({ ok: true });
    expect(await room.bought()).toEqual([['PAINTCO', mill[1], ['OIL', 'MAIN', 1.25, UNITS.litre], ...mill.slice(2)]]);
  });

  it('gives the lines the price of the supplier, in the currency of the supplier, and the order its total', async () => {
    const levels = [await screws(100, 400), await room.level('OIL', 1, 3.5), await room.level('DESK', 1, 2)];
    const price = (item: string, unit: string, of: number, currency = 'USD') =>
      room.create('purchasing', 'erp_supplier_item', { item: room.idOf(item), supplier: room.idOf('MILL'), unit, price: of, currency });
    await price('SCREW', UNITS.piece, 0.03333);
    await price('OIL', UNITS.litre, 2.35);
    await price('DESK', UNITS.piece, 100, 'EUR');
    const { data } = await room.order(levels, 'MILL');
    const [order] = await room.rows('erp_purchase_order', { order_number: data.made[0].order });
    const lines = (await room.rows('erp_purchase_order_line')).sort((a, b) => a.line_number - b.line_number);
    // 310 × 0.03333 = 10.3323 and 3.5 × 2.35 = 8.225, half away from zero (rule 27).
    expect(lines.map(({ item, price, amount }) => [room.codeOf(item), price == null ? null : Number(price), amount == null ? null : Number(amount)])).toEqual([
      ['DESK', null, null], ['OIL', 2.35, 8.23], ['SCREW', 0.03333, 10.33],
    ]);
    expect(order).toMatchObject({ currency: 'USD', status: 'draft', last_line_number: 3 });
    expect(Number(order.total)).toBe(18.56);
    expect(String(order.order_date).slice(0, 10)).toBe(day());
  });

  it('a draft asks for what its line comes to now, also for half a piece that Confirm would refuse, and what is left is whole', async () => {
    const level = await screws(100, 400);
    const { lines } = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 1, unit: UNITS.box }, { item: 'SCREW', quantity: 0.5 }] });
    await room.unitHolds('SCREW', UNITS.box, 100);
    // 400 − 90 − 100 − 0.5 = 209.5
    const [first] = await numbers();
    expect(await room.order([level])).toMatchObject({ ok: true, data: { partly: [{ item: 'SCREW', warehouse: 'MAIN', drafts: first }] } });
    expect((await room.bought())[1]).toEqual(['MILL', ['SCREW', 'MAIN', 210, UNITS.piece]]);
    expect(lines).toHaveLength(2);
  });

  it('what drafts with parts of a piece ask for adds up', async () => {
    const level = await screws(100, 400);
    await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 9.5 }, { item: 'SCREW', quantity: 0.7 }] });
    expect(await room.order([level])).toMatchObject({ ok: true }); // 400 − 90 − 10.2 = 299.8
    expect((await room.bought())[1]).toEqual(['MILL', ['SCREW', 'MAIN', 300, UNITS.piece]]);
  });

  it('what a reopened order asks for is counted once', async () => {
    const level = await screws(100, 400);
    const { id } = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 5 }] });
    await room.press('purchase', 'reopen', id);
    expect(await room.order([level])).toMatchObject({ ok: true });
    expect((await room.bought())[1]).toEqual(['MILL', ['SCREW', 'MAIN', 305, UNITS.piece]]);
  });

  it('what is added to a reopened order is not ordered again, and the message names that order', async () => {
    await room.receive('MAIN', [{ item: 'SCREW', quantity: 55 }]);
    await room.change('erp_item', 'SCREW', { preferred_supplier: room.idOf('MILL') });
    const level = await room.level('SCREW', 40, 150);
    const reopened = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 36 }] });
    await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'SCREW', quantity: 71 }] });
    const draft = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 45 }] });
    await room.press('purchase', 'reopen', reopened.id);
    expect(await room.addOrderLine('purchase', reopened.id, { item: 'SCREW', quantity: 10 })).toMatchObject({ ok: true });
    // 55 + 36 - 71 = 20 are projected and 130 are missing, of which the drafts ask for 45 and 10.
    const answer = await room.order([level]);
    expect(answer).toMatchObject({ ok: true });
    expect((await room.bought()).at(-1)).toEqual(['MILL', ['SCREW', 'MAIN', 75, UNITS.piece]]);
    const names = [reopened.number, draft.number, answer.data.made[0].order].join(', ');
    expect(await room.order([level])).toMatchObject({ ok: false, code: 'NOTHING_TO_ORDER', message: `These drafts already ask for SCREW @ MAIN: ${names}.\nNothing was ordered.` });
    // Once all are confirmed, exactly the target is projected.
    for (const { id } of await room.rows('erp_purchase_order')) await room.press('purchase', 'confirm', id);
    expect(await room.checked(level)).toMatchObject({ is_low: false, projected: 150 });
  });

  it('orders what others need not, and says for each of the rest why it was left out', async () => {
    const levels = [await screws(100, 400), await room.level('DESK', 2, 5), await room.level('OIL', 1, 3), await room.level('GLUE', 0, 0)];
    await room.change('erp_item', 'OIL', { preferred_supplier: room.idOf('PAINTCO') });
    await room.change('erp_supplier', 'PAINTCO', { active: false });
    const draft = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 5 }] });
    const left = { on_drafts: [{ item: 'DESK', warehouse: 'MAIN', drafts: draft.number }], no_supplier: 'OIL @ MAIN', not_low: 'GLUE @ MAIN' };
    const answer = await room.order(levels);
    expect(answer).toMatchObject({ ok: true, data: { ...left, made: [{ supplier: 'Mill', lines: '1' }] } });

    const drafts = await numbers();
    expect((await room.order(levels)).message!.split('\n')).toEqual([
      'Not low, so there is nothing to order: GLUE @ MAIN.',
      `These drafts already ask for DESK @ MAIN, SCREW @ MAIN: ${drafts.join(', ')}.`,
      'No active supplier is preferred for OIL @ MAIN. Choose one on the item, or name a supplier when you press Order.',
      'Nothing was ordered.',
    ]);
    expect(await numbers()).toEqual(drafts);
  });

  it('refuses a supplier who is inactive, and orders nothing that is inactive', async () => {
    const level = await screws(100, 400);
    await room.change('erp_supplier', 'PAINTCO', { active: false });
    expect(await room.order([level], 'PAINTCO')).toMatchObject({ ok: false, message: 'Nothing was ordered, because PAINTCO is inactive. Choose another supplier.' });
    await room.change('erp_item', 'SCREW', { active: false });
    expect(await room.order([level])).toMatchObject({ ok: false, code: 'NOTHING_TO_ORDER' });
    await room.change('erp_item', 'SCREW', { active: true });
    const inShop = await room.level('SCREW', 100, 400, 'SHOP');
    await room.change('erp_warehouse', 'SHOP', { active: false });
    expect(await room.order([inShop])).toMatchObject({ ok: false, message: 'Not low, so there is nothing to order: SCREW @ SHOP.\nNothing was ordered.' });
    expect(await numbers()).toEqual([]);
  });

  it('names twenty of many that were left out, and says how many more there are', async () => {
    const levels = [];
    for (let i = 1; i <= 22; i++) {
      const code = `KNOB-${String(i).padStart(2, '0')}`;
      room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: UNITS.piece, decimals: 0 })).id);
      levels.push(await room.level(code, 10, 20));
    }
    const { message } = await room.order(levels);
    expect(message).toContain('KNOB-20 @ MAIN (+2).');
    expect(message).not.toContain('KNOB-21');
  });

  it('rounds up to the decimals of the item what a target asks for', async () => {
    const levels = [await screws(100, 400.5), await room.level('OIL', 1, 1.00005)];
    expect(await room.order(levels, 'MILL')).toMatchObject({ ok: true });
    expect(await room.bought()).toEqual([['MILL', ['OIL', 'MAIN', 1.001, UNITS.litre], ['SCREW', 'MAIN', 311, UNITS.piece]]]);
  });

  it('a buyer goes on with the draft: another line gets the next number, and the total follows', async () => {
    const level = await screws(100, 400);
    await room.order([level]);
    const [{ id }] = await room.rows('erp_purchase_order');
    expect(await room.addOrderLine('purchase', id, { item: 'DESK', quantity: 2, price: 50 })).toMatchObject({ ok: true });
    expect((await room.rows('erp_purchase_order_line')).map(({ line_number }) => line_number).sort()).toEqual([1, 2]);
    expect(Number((await room.rows('erp_purchase_order'))[0].total)).toBe(100);
  });
});
