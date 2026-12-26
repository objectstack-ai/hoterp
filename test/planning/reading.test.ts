import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { baseQuantity, whole } from '../../src/logic/quantities';
import { reading } from '../../src/logic/planning/reading';
import { openInstalled, T, type Installed } from './installed';

/**
 * Rules 253 to 256 of docs/stages/05/design.md: what of the documents a run counts, and with how much. The numbers are worked out by hand from the tables of the design. PIN is bought and takes
 * five days. Its *cover* is what is there and comes, less what is needed, once the suggestions are added.
 */
let app: Installed;
beforeAll(async () => {
  app = await openInstalled();
  await app.pin();
  await app.create('masterData', 'erp_item_unit', { item: app.idOf('PIN'), unit: 'XBX', base_units_per_unit: 12 });
});
beforeEach(async () => {
  await app.begin();
  await app.pin();
});
afterEach(() => void vi.useRealTimers());
afterAll(() => app?.close());

const pin = (quantity: number, more: Record<string, unknown> = {}) => [{ item: 'PIN', quantity, ...more }];
const coverOfPin = async () => (await app.plans()).cover.PIN ?? null;
const edit = (object: string, name: string, values: Record<string, unknown>, by: 'purchasing' | 'sales' | 'production' = 'purchasing') => app.good(app.call(by, 'PATCH', `/data/${object}/${app.of(name)}`, values));

describe('Supplies (rule 255)', () => {
  it('a confirmed purchase order: what is open, and nothing once it is closed', async () => {
    await app.bought('P1', pin(10, { expected_on: T(9) }));
    await app.received({ with: 'MILL', lines: [{ for: app.of('P1/1'), quantity: 4 }] });
    expect(await coverOfPin()).toBe(10); // 4 are there, 6 come
    await app.does('erp_purchase_order', 'erp_close_purchase_order', 'P1', 'purchasing');
    expect(await coverOfPin()).toBe(4);
  });

  it('a draft purchase order: the base quantity, nothing for a line that Confirm would refuse, and nothing once it is cancelled', async () => {
    await app.draftPurchase('P1', [...pin(2.5, { unit: 'XBX' }), ...pin(0.5)]); // 2.5 × 12 = 30; there is no half PIN
    expect(await coverOfPin()).toBe(30);
    await app.does('erp_purchase_order', 'erp_cancel_purchase_order', 'P1', 'purchasing');
    expect(await coverOfPin()).toBe(null);
  });

  it('a confirmed order that is back in draft: what was confirmed, and nothing of what was typed since, until the next Confirm', async () => {
    await app.bought('P1', pin(10, { expected_on: T(9) }));
    await app.does('erp_purchase_order', 'erp_reopen_purchase_order', 'P1', 'purchasing');
    await edit('erp_purchase_order_line', 'P1/1', { quantity: 15 });
    expect(await coverOfPin()).toBe(10); // the 15 are not agreed with the supplier yet
    const added = await app.good(app.addOrderLine('purchase', app.of('P1'), { item: 'PIN', quantity: 3 }));
    app.named('P1/2', (added.record ?? added).id);
    expect(await coverOfPin()).toBe(10); // nor are the 3
    await app.does('erp_purchase_order', 'erp_confirm_purchase_order', 'P1', 'purchasing');
    expect(await coverOfPin()).toBe(18);
  });

  it('requests: open on a submitted one, the base quantity on a draft, and nothing on one that is rejected or closed', async () => {
    await app.asked('R1', [['PIN', 10, { needed_by: T(9) }]]);
    expect(await coverOfPin()).toBe(10);
    await app.bought('P1', pin(4, { expected_on: T(9), purchase_request_line: app.of('R1/1') }));
    expect(await coverOfPin()).toBe(10); // 6 are still open, 4 are on order
    await app.asks('close', app.of('R1'));
    expect(await coverOfPin()).toBe(4);
    await app.asked('R2', [['PIN', 100]]);
    await app.asks('reject', app.of('R2'), { reason: 'Too many' });
    expect(await coverOfPin()).toBe(4);
    await app.asked('R3', [['PIN', 2, { unit: 'XBX' }], [null, 7, { description: 'A lamp' }]], { submitted: false });
    expect(await coverOfPin()).toBe(28); // 4 + 2 × 12
  });

  it('stock: what is on hand less what waits and is held, of the batches that are not blocked and have not expired today', async () => {
    await app.planned('GLUE', {});
    for (const [batch, expires, quantity] of [['OLD', -1, 1], ['LAST', 0, 2], ['NEW', 90, 4], ['BAD', 90, 8]] as const) {
      await app.batch('GLUE', batch, T(expires));
      // Goods that have expired cannot come in, so this batch came in the day before.
      app.on(expires < 0 ? expires : 0);
      await app.receive('MAIN', [{ item: 'GLUE', batch, quantity }]);
      app.on(0);
    }
    await app.good(app.press('erp_batch', 'erp_block_batch', app.idOf('BAD'), 'qualityManager', { why: 'It smells' }));
    await app.holds({ PIN: 10 });
    const [{ id }] = await app.rows('erp_stock_balance', { item: app.idOf('PIN') });
    await app.write('erp_stock_balance', id, { waiting: 3, held: 2 });
    expect((await app.plans()).cover).toEqual({ GLUE: 6, PIN: 5 });
  });

  it('work orders: the quantity of one that was never released, then what is open, also while it is changed, and nothing once it is finished or cancelled', async () => {
    await app.works('W1', 'PIN', 10, { released: false });
    expect(await coverOfPin()).toBe(10);
    await app.does('erp_work_order', 'erp_release_work_order', 'W1', 'production');
    await app.good(app.press('erp_work_order_operation', 'erp_report_operation', (await app.rows('erp_work_order_operation', { work_order: app.of('W1') }))[0].id, 'shopFloor', { good_quantity: 3 }));
    await app.issue('MAIN', [{ item: 'PIN', quantity: 3 }]);
    expect(await coverOfPin()).toBe(7);
    await app.does('erp_work_order', 'erp_reopen_work_order', 'W1', 'production');
    expect(await coverOfPin()).toBe(7);
    await app.does('erp_work_order', 'erp_release_work_order', 'W1', 'production');
    await app.does('erp_work_order', 'erp_finish_work_order', 'W1', 'production', { finish_anyway: true });
    expect(await coverOfPin()).toBe(null);
    await app.works('W2', 'PIN', 5, { released: false });
    await app.does('erp_work_order', 'erp_cancel_work_order', 'W2', 'production');
    expect(await coverOfPin()).toBe(null);
  });
});

describe('Needs (rule 254)', () => {
  const suggested = async () => (await app.plans()).suggested;

  it('sales orders: what is open, nothing on one that was never confirmed, and nothing once it is cancelled', async () => {
    await app.draftSale('S1', pin(50, { promised_on: T(10) }));
    expect(await suggested()).toEqual([]);
    await app.holds({ PIN: 4 });
    await app.sold('S2', pin(10, { promised_on: T(10) }));
    await app.delivered({ with: 'NORTH', lines: [{ for: app.of('S2/1'), quantity: 4 }] });
    expect(await suggested()).toEqual(['order 6 PIN for T+10 on T+5']);
    await app.does('erp_sales_order', 'erp_reopen_sales_order', 'S2', 'sales');
    expect(await suggested()).toEqual(['order 6 PIN for T+10 on T+5']);
    await app.does('erp_sales_order', 'erp_close_sales_order', 'S2', 'sales');
    expect(await suggested()).toEqual([]);
  });

  /** 2 PIN for each DESK, by hand. DESK is planned by level and takes three days. */
  const desks = async (name: string, quantity: number, more: Record<string, unknown> = {}) => {
    await app.good(app.call('production', 'PATCH', `/data/erp_item/${app.idOf('DESK')}`, { days_to_get_it: 3 }));
    await app.works(name, 'DESK', quantity, { materials: [['PIN', 2]], due_on: T(10), ...more });
  };

  it('materials: planned before the first release, still needed after it, by the days of a product that is planned by level', async () => {
    await desks('W1', 5, { released: false });
    expect(await suggested()).toEqual(['order 10 PIN for T+7 on T+2']); // T+10 less 3 days
    await app.holds({ PIN: 4 });
    await app.does('erp_work_order', 'erp_release_work_order', 'W1', 'production');
    const issue = await app.create('clerk', 'erp_material_issue', { work_order: app.of('W1'), kind: 'issue', warehouse: app.idOf('MAIN') });
    await app.create('clerk', 'erp_material_issue_line', { material_issue: issue.id, material: app.of('W1/1'), item: app.idOf('PIN'), quantity: 4 });
    await app.good(app.press('erp_material_issue', 'erp_post_material_issue', issue.id, 'clerk'));
    expect(await suggested()).toEqual(['order 6 PIN for T+7 on T+2']);
    await app.does('erp_work_order', 'erp_reopen_work_order', 'W1', 'production');
    expect(await suggested()).toEqual(['order 6 PIN for T+7 on T+2']);
    await app.does('erp_work_order', 'erp_release_work_order', 'W1', 'production');
    await app.does('erp_work_order', 'erp_finish_work_order', 'W1', 'production', { finish_anyway: true });
    expect(await suggested()).toEqual([]);
  });

  it('a material without a warehouse is needed where the product goes', async () => {
    await app.good(app.warehouse('SHOP', { planned: 'by_itself' }));
    await desks('W1', 5, { released: false, material_warehouse: null, product_warehouse: app.idOf('SHOP') });
    expect(await suggested()).toEqual(['order 10 PIN for T+7 on T+2 in SHOP']);
  });

  it('what is reserved for a material is not there for a customer', async () => {
    await app.holds({ PIN: 10 });
    await desks('W1', 5); // it reserves the 10 when it is released
    await app.sold('S1', pin(4, { promised_on: T(6) }));
    expect(await suggested()).toEqual(['order 4 PIN for T+6 on T+1']);
  });

  it('a purchase order line for a material covers that one first (rule 256)', async () => {
    await desks('W1', 5);
    await app.sold('S1', pin(4, { promised_on: T(6) }));
    await app.bought('P1', pin(10, { expected_on: T(5), work_order_material: app.of('W1/1') }));
    expect(await suggested()).toEqual(['order 4 PIN for T+6 on T+1']);
  });
});

describe('Many of them', () => {
  it('more than a page of lines, each of another order', async () => {
    const orders = Array.from({ length: 1100 }, (_, i) => ({ id: `many-${String(i).padStart(4, '0')}`, order_number: `MANY-${String(i).padStart(4, '0')}`, customer: app.idOf('NORTH'), currency: 'USD', status: 'confirmed', order_date: T() }));
    const lines = orders.map(({ id }) => ({ id: `line-${id}`, sales_order: id, customer: app.idOf('NORTH'), line_number: 1, item: app.idOf('PIN'), warehouse: app.idOf('MAIN'), quantity: 1, price: 1, promised_on: T(10), unit: 'H87', base_unit: 'H87', base_quantity: 1, open_quantity: 1, reserved_quantity: 0 }));
    // Beneath the app, without what a person's save checks.
    const beneath = { context: { isSystem: true, skipTriggers: true } };
    try {
      for (const [object, rows] of [['erp_sales_order', orders], ['erp_sales_order_line', lines]] as const)
        for (let i = 0; i < rows.length; i += 100) await app.engine.insert(object, rows.slice(i, i + 100), beneath);
      const plan = await app.plans();
      expect(plan.suggested).toEqual(['order 1100 PIN for T+10 on T+5']);
      expect(plan.rows[0].what_for.split('\n')).toHaveLength(6);
    } finally {
      // Away again directly in the database. Through the app, `begin` of the next test would take each row by itself, for about a minute.
      const database = app.engine.getDriverForObject('erp_sales_order');
      await database.execute(`delete from "erp_sales_order_line" where "id" like 'line-many-%'`);
      await database.execute(`delete from "erp_sales_order" where "id" like 'many-%'`);
    }
  }, 120_000);

  /** A database that has only what the reading asks for here: the settings, a warehouse, an item, and `lines` rows of sales orders. */
  const read = (lines: number, item = 'PIN') => {
    let asked = 0;
    const all: Record<string, Record<string, unknown>[]> = { erp_warehouse: [{ id: 'MAIN', code: 'MAIN' }], erp_item: [{ id: 'PIN', code: 'PIN', base_unit: 'H87', decimals: 0 }] };
    const api = {
      object: (object: string) => ({
        findOne: async () => ({ main_warehouse: 'MAIN' }),
        count: async () => 1,
        async find({ where, limit }: { where: any; limit: number }) {
          if (object === 'erp_sales_order') return where.id.$in.map((id: string) => ({ id, order_number: id }));
          if (object !== 'erp_sales_order_line') return where.id?.$gt === '' ? (all[object] ?? []) : [];
          const from = where.id.$gt === '' ? 0 : Number(where.id.$gt) + 1;
          const page = Array.from({ length: Math.min(limit, lines - from) }, (_, i) => ({ id: String(from + i).padStart(9, '0'), sales_order: 'S1', customer: 'C', line_number: 1, item, warehouse: 'MAIN', open_quantity: 1 }));
          asked += page.length;
          return page;
        },
      }),
    };
    const answer = reading({ api: api as never, whole, baseQuantity, dayOf: () => T() })(T(), async () => {});
    return answer.then(({ refused, input }) => ({ refused, lines: input?.sales_order_lines.length, asked }));
  };
  it('up to 200,000 needs, supplies and lines of bills (rule 262), and it stops at the first page with more', async () => {
    expect(await read(200_000)).toMatchObject({ refused: undefined, lines: 200_000 });
    expect(await read(300_000)).toMatchObject({ refused: ['too_many_rows', { most: '200000' }], asked: 201_000 });
    // An item planned by level is not calculated.
    expect(await read(300_000, 'BOLT')).toMatchObject({ refused: undefined, lines: 0 });
  });
});
