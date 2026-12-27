import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../../objectstack.config';
import type { Role } from '../fixtures/stock-company';
import { openShop, type Shop } from './workshop/shop';

type Row = Record<string, any>;
const PLANS = ['erp_item.inspect_when_received', 'erp_item.inspect_when_returned', 'erp_item.inspect_when_made'];
/** A set as a company makes it on the screen, from one of ours: it names no field but these. */
const ownOf = (name: string, fields: Row = {}, as = `own_${name.slice(4)}`) =>
  ({ ...(config.permissions as Row[]).find((set) => set.name === name)!, name: as, label: as, isDefault: false, fields });
const editable = (fields: string[]) => Object.fromEntries(fields.map((field) => [field, { readable: true, editable: true }]));

/** Somebody may hold several sets, of ours and of the company's own. The platform asks only those that name a field, and takes a button away from whoever may not read a field that it reads. */
describe('Sets of permissions beside each other', () => {
  let shop: Shop;
  let count = 0;
  beforeAll(async () => {
    const own = [
      ownOf('erp_shop_floor'), ownOf('erp_inspector'), ownOf('erp_quality_manager'), ownOf('erp_quality_manager', editable(PLANS), 'own_says_plans'),
      ownOf('erp_production', { 'erp_work_order_operation.bill_operation': { readable: true, editable: false } }, 'own_says_bills'),
    ];
    shop = await openShop({ ...config, permissions: [...config.permissions!, ...own] } as unknown as Parameters<typeof openShop>[0]);
    await shop.activeBill({
      item: 'DESK', makes: 1, lines: [{ item: 'TOP', quantity: 1, how_taken: 'when_reported' }],
      operations: [{ operation_number: 10, name: 'Assemble', reported: true }, { operation_number: 20, name: 'Pack', reported: true }],
    });
    await shop.holds({ TOP: 1000 });
  });
  afterAll(() => shop?.close());

  const holding = async (...sets: string[]) => {
    const email = `both${++count}@example.com`;
    (shop.tokens as Row)[email] = await shop.stack.signUp(email);
    const [{ id: user_id }] = await shop.rows('sys_user', { email });
    for (const permission_set of sets) await shop.stack.seed('sys_user_permission_set', [{ user_id, permission_set }]);
    return email as Role;
  };
  const read = async (by: Role, object: string, id: string) => (await shop.call(by, 'GET', `/data/${object}/${id}`)).data.record as Row;
  const inspected = async () => {
    const order = await shop.draft('DESK', 10);
    expect(await shop.inspects(order.id, 10)).toMatchObject({ ok: true });
    await shop.release(order.id);
    return { order: order.id as string, step: (await shop.operation(order.id, 10)).id as string };
  };

  it.each(['erp_fetches_materials', 'erp_sales'])('a copy of Shop Floor or Inspector that names no field keeps its buttons beside %s', async (beside) => {
    const [worker, inspector] = [await holding('own_shop_floor', beside), await holding('own_inspector', beside)];
    const { order, step } = await inspected();
    expect(await shop.press('erp_work_order_operation', 'erp_start_operation', step, worker)).toMatchObject({ ok: true });
    expect(await shop.press('erp_work_order_operation', 'erp_report_operation', step, worker, { good_quantity: 4 })).toMatchObject({ ok: true });
    const [{ id }] = await shop.lookedAt(order, 10);
    expect(await shop.inspections.start(id, inspector)).toMatchObject({ ok: true });
    expect(await shop.inspections.finish(id, {}, inspector)).toMatchObject({ ok: true });
  });

  it('who reads plans by one position sees them beside a position that does not', async () => {
    const { order, step } = await inspected();
    await shop.did(order, 10, 4);
    const [{ id }] = await shop.lookedAt(order, 10);
    const plan = shop.idOf('LOOK');
    await shop.inspectsMade('TOP');
    for (const beside of ['erp_sales', 'erp_fetches_materials']) {
      const both = await holding('erp_master_data', beside);
      expect([(await read(both, 'erp_work_order_operation', step)).plan, (await read(both, 'erp_inspection', id)).plan, (await read(both, 'erp_item', shop.idOf('TOP'))).inspect_when_made]).toEqual([plan, plan, plan]);
    }
  });

  it('two positions that only read the plans of an item do not set them together', async () => {
    const both = await holding('erp_stock_clerk', 'erp_production');
    expect(await shop.call(both, 'PATCH', `/data/erp_item/${shop.idOf('LEG')}`, { inspect_when_made: shop.idOf('LOOK') })).toMatchObject({ ok: false, status: 403 });
  });

  // What the page *Who May Do What* tells an administrator to write in a set of their own.
  it('a set of the company sets the plans of items when it names them as editable, and not without', async () => {
    const set = async (by: Role) => (await shop.call(by, 'PATCH', `/data/erp_item/${shop.idOf('LEG')}`, { inspect_when_made: shop.idOf('LOOK') })).status;
    expect([await set(await holding('own_quality_manager')), await set(await holding('own_says_plans'))]).toEqual([403, 200]);
  });

  it('a set of the company that reads bills shows Copied From beside Shop Floor when it names it', async () => {
    const { step } = await inspected();
    const { bill_operation } = (await shop.rows('erp_work_order_operation', { id: step }))[0]!;
    expect(bill_operation).toBeTruthy();
    expect((await read(await holding('erp_shop_floor', 'own_says_bills'), 'erp_work_order_operation', step)).bill_operation).toBe(bill_operation);
  });
});
