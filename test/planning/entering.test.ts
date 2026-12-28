import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { openPlanner, type Planner } from './planner';

/** Rules 251 and 252 of docs/stages/05/design.md: how an item and a warehouse are planned. */
let room: Planner;
beforeAll(async () => {
  room = await openPlanner();
});
beforeEach(() => room.empty());
afterAll(() => room?.close());

const item = (code: string, values: Record<string, unknown>, by: 'masterData' | 'purchasing' | 'production' = 'masterData') => room.call(by, 'PATCH', `/data/erp_item/${room.idOf(code)}`, values);
const NEED = { planned_by: 'need', get_it_by: 'buying' };

describe('How an item is planned', () => {
  it('is chosen by whoever buys or makes, and they change nothing else of the item', async () => {
    for (const [role, get_it_by] of [['purchasing', 'buying'], ['production', 'making']] as const) {
      expect(await item('LEG', { planned_by: 'need', get_it_by, days_to_get_it: 10, smallest_order: 20, in_multiples_of: 50, days_together: 3 }, role)).toMatchObject({ ok: true });
      await item('LEG', { name: 'Stolen' }, role);
      const [leg] = await room.rows('erp_item', { id: room.idOf('LEG') });
      expect(leg).toMatchObject({ name: 'Leg', planned_by: 'need', get_it_by, days_to_get_it: 10, days_together: 3 });
      expect([Number(leg.smallest_order), Number(leg.in_multiples_of)]).toEqual([20, 50]);
    }
    for (const role of ['clerk', 'manager', 'sales', 'employee'] as const)
      expect(await room.call(role, 'PATCH', `/data/erp_item/${room.idOf('LEG')}`, { planned_by: 'level' })).toMatchObject({ ok: false, status: 403 });
  });

  it('somebody who buys and keeps the master data changes the whole item', async () => {
    const [{ id: user_id }] = await room.rows('sys_user', { email: 'purchasing@example.com' });
    const [{ id }] = await room.stack.seed('sys_user_permission_set', [{ user_id, permission_set: 'erp_master_data' }]) as { id: string }[];
    expect(await item('LEG', { description: 'Of beech', planned_by: 'need', get_it_by: 'buying' }, 'purchasing')).toMatchObject({ ok: true });
    expect((await room.rows('erp_item', { id: room.idOf('LEG') }))[0]).toMatchObject({ description: 'Of beech', planned_by: 'need' });
    await room.engine.delete('sys_user_permission_set', { where: { id }, context: { isSystem: true } });
  });

  it.each([
    ['LEG', { smallest_order: 2.5 }, 'The smallest order of LEG cannot be 2.5, because the item is kept in whole numbers.'],
    ['LEG', { in_multiples_of: 0.5 }, 'LEG cannot come in multiples of 0.5, because the item is kept in whole numbers.'],
    ['OIL', { smallest_order: 1.2345 }, 'The smallest order of OIL cannot be 1.2345, because the item is kept in at most 3 decimals.'],
    ['OIL', { in_multiples_of: 1.2345 }, 'OIL cannot come in multiples of 1.2345, because the item is kept in at most 3 decimals.'],
    ['LEG', { smallest_order: 0 }, 'The smallest order must be above zero. Leave it empty if there is none.'],
    ['LEG', { in_multiples_of: -5 }, 'What it comes in multiples of must be above zero. Leave it empty if there is none.'],
    ['ASSEMBLY', NEED, 'A service is never in stock, so it is not planned by need. Choose Planned By Level first.'],
  ])('%s refuses %o', async (code, values, message) => {
    const answer = await item(code, values);
    expect(answer).toMatchObject({ ok: false, status: 400 });
    expect(answer.message).toContain(message);
  });

  it('the decimals of an item cannot become fewer than its smallest order has', async () => {
    const code = `PASTE-${Date.now()}`;
    await room.newItem(code, { decimals: 3, smallest_order: 0.125 });
    expect(await item(code, { decimals: 2 })).toMatchObject({ ok: false, message: expect.stringContaining('at most 2 decimals') });
    expect(await item(code, { decimals: 2, smallest_order: 0.25 })).toMatchObject({ ok: true });
  });

  it('by need asks how we get it', async () => {
    expect(await room.call('masterData', 'POST', '/data/erp_item', { code: `X-${Date.now()}`, name: 'X', base_unit: 'H87', decimals: 0, planned_by: 'need' })).toMatchObject({ ok: false, status: 400 });
  });

  it('the first item by need names the warehouses that are planned, and the second does not', async () => {
    await room.newWarehouse('RETURNS', { planned: 'not_at_all' });
    const noticeOf = async (code: string) => {
      const response = await room.stack.apiAs(room.tokens.masterData, 'PATCH', `/data/erp_item/${room.idOf(code)}`, NEED);
      const json: any = await response.json();
      return json.notice ?? json.data?.notice;
    };
    expect(await noticeOf('LEG')).toBe('Planned together, and all their stock counts: MAIN, SHOP. Left out: RETURNS.');
    expect(await noticeOf('BOARD')).toBeUndefined();
  });
});

describe('How a warehouse is planned', () => {
  it('EX-05-12 A third warehouse is planned with SHOP only when SHOP is planned by itself', async () => {
    await room.newWarehouse('SECOND');
    const withShop = { planned: 'with_another', planned_with: room.idOf('SHOP') };
    expect(await room.warehouse('SECOND', withShop)).toMatchObject({ status: 409, message: 'SHOP is not planned by itself, so SECOND cannot be planned together with it. Change SHOP first.' });
    expect(await room.warehouse('SHOP', { planned: 'by_itself' })).toMatchObject({ ok: true });
    expect(await room.warehouse('SECOND', withShop)).toMatchObject({ ok: true });
    // SHOP stays as it is until SECOND is changed.
    expect(await room.warehouse('SHOP', { planned: 'not_at_all' })).toMatchObject({ message: 'SECOND is planned together with SHOP, so SHOP stays planned by itself. Change that first.' });
    expect(await room.settings({ main_warehouse: room.idOf('SHOP') })).toMatchObject({ message: 'SECOND is planned together with SHOP, so SHOP cannot become the main one. Change that first.' });
    // Another choice forgets the other warehouse.
    expect(await room.warehouse('SECOND', { planned: 'with_main' })).toMatchObject({ ok: true });
    expect((await room.rows('erp_warehouse', { id: room.idOf('SECOND') }))[0].planned_with).toBeNull();
    expect(await room.settings({ main_warehouse: room.idOf('SHOP') })).toMatchObject({ message: 'SHOP is not planned together with the main warehouse, so it cannot become the main one. Change that on the warehouse first.' });
    expect(await room.warehouse('SHOP', { planned: 'with_main' })).toMatchObject({ ok: true });
    expect(await room.settings({ main_warehouse: room.idOf('SHOP') })).toMatchObject({ ok: true });
  });

  it('the main one is planned as the main one and nothing else', async () => {
    for (const planned of ['by_itself', 'not_at_all'])
      expect(await room.warehouse('MAIN', { planned })).toMatchObject({
        status: 409, message: 'MAIN is the main warehouse for planning, so it is planned as that and nothing else. Choose another main warehouse in HotERP Settings first.',
      });
    expect(await room.warehouse('SHOP', { planned: 'with_another', planned_with: room.idOf('MAIN') })).toMatchObject({
      message: 'MAIN is the main warehouse for planning. To plan SHOP together with it, choose Together with the Main One.',
    });
    expect(await room.warehouse('SHOP', { planned: 'with_another', planned_with: room.idOf('SHOP') })).toMatchObject({ message: 'SHOP cannot be planned together with itself. Choose By Itself, or another warehouse.' });
  });
});

describe('A reorder level of an item that is planned by need', () => {
  it('EX-05-08 is not low, and Order and Request say that the item is planned', async () => {
    const pin = `PIN-${Date.now()}`;
    await room.newItem(pin);
    const level = async (code: string) => (await room.create('manager', 'erp_reorder_level', { item: room.idOf(code), warehouse: room.idOf('MAIN'), minimum: 20, target: 100 })).id as string;
    const levels = [await level(pin), await level('DESK')];
    const check = () => room.stack.kernel.getService<any>('job').trigger('erp_check_reorder_levels');
    const found = async (id: string) => {
      const [{ is_low, projected_quantity, suggested_quantity }] = await room.rows('erp_reorder_level', { id });
      return [Boolean(is_low), projected_quantity == null ? null : Number(projected_quantity), suggested_quantity == null ? null : Number(suggested_quantity)];
    };
    await check();
    expect([await found(levels[0]), await found(levels[1])]).toEqual([[false, null, null], [true, 0, 100]]);
    await room.plan();
    await check();
    expect(await found(levels[0])).toEqual([false, null, null]);

    const supplier = room.idOf('MILL');
    expect(await room.pressTicked('erp_reorder_level', 'erp_order_low_stock', [levels[0]], 'purchasing', { supplier })).toMatchObject({
      code: 'NOTHING_TO_ORDER', message: expect.stringContaining(`Planned by need, so the plan says what to order: ${pin} @ MAIN. See Suggestions, view To Order.`),
    });
    expect(await room.pressTicked('erp_reorder_level', 'erp_request_low_stock', [levels[0]], 'purchasing')).toMatchObject({ code: 'NOTHING_TO_REQUEST', message: expect.stringContaining('Planned by need') });
    // The others of the same press go on, and the answer names what was left out.
    expect((await room.pressTicked('erp_reorder_level', 'erp_order_low_stock', levels, 'purchasing', { supplier })).data).toMatchObject({ made: [{ lines: '1' }], planned: `${pin} @ MAIN` });
    expect((await room.rows('erp_purchase_order_line')).map(({ item }) => room.codeOf(item))).toEqual(['DESK']);
  });

  it('Request What Is Missing passes over a planned item and says so', async () => {
    const pin = `PIN-${Date.now()}`;
    await room.newItem(pin);
    const orderOf = async (codes: string[]) => {
      const { id } = await room.create('sales', 'erp_sales_order', { customer: room.idOf('NORTH') });
      for (const code of codes) await room.create('sales', 'erp_sales_order_line', { sales_order: id, item: room.idOf(code), quantity: 4, warehouse: room.idOf('MAIN'), price: 1, promised_on: day(10) });
      expect(await room.press('erp_sales_order', 'erp_confirm_sales_order', id, 'sales')).toMatchObject({ ok: true });
      return id as string;
    };
    const request = (id: string) => room.press('erp_sales_order', 'erp_request_missing', id, 'sales');
    expect(await request(await orderOf([pin]))).toMatchObject({ code: 'NOTHING_TO_REQUEST', message: expect.stringContaining(`The plan says what to order of ${pin}, because they are planned by need.`) });
    expect((await request(await orderOf([pin, 'LEG']))).data).toMatchObject({ outcome: 'planned', planned: pin, lines: '1' });
    expect((await room.rows('erp_purchase_request_line')).map(({ item }) => room.codeOf(item))).toEqual(['LEG']);
  });
});

it('an item and a warehouse that are deleted take their part of the plan along', async () => {
  const code = `GONE-${Date.now()}`;
  const id = await room.newItem(code);
  await room.plan();
  expect(await room.suggestions()).toEqual({ [code]: 'order 1 MAIN' });
  expect(await room.call('masterData', 'DELETE', `/data/erp_item/${id}`)).toMatchObject({ ok: true });
  expect([await room.suggestions(), await room.rows('erp_plan_item')]).toEqual([{}, []]);

  await room.newWarehouse(code, {});
  await room.settings({ main_warehouse: room.idOf(code) });
  await room.newItem(`${code}-2`);
  await room.plan();
  await room.settings({ main_warehouse: room.idOf('MAIN') });
  expect(await room.call('masterData', 'DELETE', `/data/erp_warehouse/${room.idOf(code)}`)).toMatchObject({ ok: true });
  expect(await room.suggestions()).toEqual({});
});
