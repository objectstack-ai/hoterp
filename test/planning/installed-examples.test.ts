import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { openInstalled, T, type Installed } from './installed';

/**
 * The examples of docs/stages/05/examples.md in the installed app: real documents, *Calculate*, the run and its lists. test/planning/examples.test.ts asks the calculation alone.
 * The clock stands at noon.
 */
let app: Installed;
beforeAll(async () => {
  app = await openInstalled();
});
beforeEach(() => app.begin());
afterEach(() => void vi.useRealTimers());
afterAll(() => app?.close());

const FIRST = [
  'order 20 BOARD for T+15 on T+8',
  'make 26 DESK for T+20 on T+18',
  'order 2.5 GLUE for T+18 on T+14',
  'order 100 LEG for T+18 on T+8',
  'order 200 SCREW for T+18 on T+13',
  'make 16 TOP for T+18 on T+15',
];
const without = (list: string[], ...items: string[]) => list.filter((one) => !items.some((item) => one.includes(` ${item} `)));
/** "The usual stock. Order S1: 30 DESK promised T+20; it reserves the 4 that are there." */
const first = async () => {
  await app.desks();
  await app.usualStock();
  await app.sold('S1', [{ item: 'DESK', quantity: 30, promised_on: T(20) }]);
};
const pin = (quantity: number, more: Record<string, unknown> = {}) => [{ item: 'PIN', quantity, ...more }];
const by_hand = { reserve_stock: 'by_hand' };

describe('Working out the plan', () => {
  it('EX-05-01, EX-05-21, EX-05-02: all levels at once, nothing new, and a second order', async () => {
    await first();
    const plan = await app.plans();
    expect(plan.suggested).toEqual(FIRST);
    expect([plan.messages, plan.late, plan.problems]).toEqual([[], [], []]);
    expect(plan.cover).toEqual({ DESK: 0, TOP: 0, LEG: 36, SCREW: 163, GLUE: 2.2, BOARD: 3 });
    // What each of them brings to whom: of 30 desks 4 are there, of 26 tops 10, of 104 legs 40, of 437 screws 400 beside the minimum of 100, of 1.3 glue 1, and of 32 boards 15.
    const [{ order_number }] = await app.rows('erp_sales_order');
    expect(Object.fromEntries((plan.rows as Record<string, any>[]).map(({ item_code, what_for }) => [item_code, what_for]))).toEqual({
      BOARD: `Suggested TOP: 17 on ${T(15)}`, DESK: `${order_number} · 1: 26 on ${T(20)}`, GLUE: `Suggested DESK: 0.300 on ${T(18)}`, LEG: `Suggested DESK: 64 on ${T(18)}`,
      SCREW: `Suggested DESK: 37 on ${T(18)}`, TOP: `Suggested DESK: 16 on ${T(18)}`,
    });

    const again = await app.plans();
    expect(again.rows).toEqual(plan.rows);

    await app.sold('S2', [{ item: 'DESK', quantity: 10, promised_on: T(12) }]);
    expect((await app.plans()).suggested).toEqual([
      'order 40 BOARD for T+15 on T+8', 'make 10 DESK for T+12 on T+10', 'make 26 DESK for T+20 on T+18', 'order 2.5 GLUE for T+18 on T+14', 'order 150 LEG for T+18 on T+8',
      'order 400 SCREW for T+18 on T+13', 'make 26 TOP for T+18 on T+15',
    ]);
  });

  it('EX-05-03: it cannot be there in time', async () => {
    await app.desks();
    await app.sold('S1', [{ item: 'DESK', quantity: 10, promised_on: T(6) }]);
    const plan = await app.plans();
    expect(plan.suggested).toEqual([
      'order 20 BOARD for T+1 on T', 'make 10 DESK for T+6 on T+4', 'order 2.5 GLUE for T+4 on T', 'order 50 LEG for T+4 on T', 'order 400 SCREW for T+4 on T', 'make 10 TOP for T+4 on T+1',
    ]);
    expect(plan.ready).toEqual(['BOARD ready T+7, late by 6', 'DESK ready T+12, late by 6', 'GLUE ready T+4', 'LEG ready T+10, late by 6', 'SCREW ready T+5, late by 1', 'TOP ready T+10, late by 6']);
    expect(plan.late).toEqual(['10 DESK of S1/1, T+6, possible T+12']);
  });

  it('EX-05-04 to EX-05-06: one for one, days together, smallest order and multiples', async () => {
    await app.pin();
    await app.sold('S1', [...pin(4, { promised_on: T(10) }), ...pin(3, { promised_on: T(12) }), ...pin(2, { promised_on: T(12) }), ...pin(5, { promised_on: T(30) })]);
    expect((await app.plans()).suggested).toEqual(['order 4 PIN for T+10 on T+5', 'order 5 PIN for T+12 on T+7', 'order 5 PIN for T+30 on T+25']);

    await app.begin();
    await app.pin({ days_together: 7 });
    await app.needs([4, 10], [3, 12], [2, 17], [6, 18], [5, 30]);
    expect((await app.plans()).suggested).toEqual(['order 9 PIN for T+10 on T+5', 'order 6 PIN for T+18 on T+13', 'order 5 PIN for T+30 on T+25']);

    await app.begin();
    await app.pin({ smallest_order: 25, in_multiples_of: 12 });
    await app.needs([4, 10], [40, 20]);
    const plan = await app.plans();
    expect(plan.suggested).toEqual(['order 36 PIN for T+10 on T+5', 'order 36 PIN for T+20 on T+15']);
    expect(plan.cover).toEqual({ PIN: 28 });
  });

  it('EX-05-07: the minimum', async () => {
    await app.pin();
    await app.minimum('PIN', 20);
    await app.holds({ PIN: 30 });
    await app.sold('S1', pin(25, { promised_on: T(10) }), by_hand);
    expect((await app.plans()).suggested).toEqual(['order 15 PIN for T+10 on T+5']);
    await app.does('erp_sales_order', 'erp_reserve_stock', 'S1', 'sales');
    expect((await app.plans()).suggested).toEqual(['order 15 PIN for T+5 on T']);

    await app.begin();
    await app.pin();
    await app.minimum('PIN', 20);
    await app.holds({ PIN: 12 });
    const alone = await app.plans();
    expect([alone.suggested, alone.ready]).toEqual([['order 8 PIN for T+5 on T'], ['PIN ready T+5']]);

    await app.begin();
    await app.pin();
    await app.minimum('PIN', 20);
    await app.bought('P1', pin(20, { expected_on: T(9) }));
    const coming = await app.plans();
    expect([coming.suggested, coming.messages]).toEqual([[], []]);
  });

  it('EX-05-09: an item planned by level', async () => {
    await first();
    await app.good(app.call('purchasing', 'PATCH', `/data/erp_item/${app.idOf('SCREW')}`, { planned_by: 'level' }));
    expect((await app.plans()).suggested).toEqual(without(FIRST, 'SCREW'));
  });

  it('EX-05-10: a made item without a bill', async () => {
    await first();
    const [{ id }] = await app.rows('erp_bill_of_materials', { item: app.idOf('TOP') });
    await app.write('erp_bill_of_materials', id, { status: 'retired', active_key: null });
    const plan = await app.plans();
    expect(plan.suggested).toEqual(without(FIRST, 'TOP', 'BOARD'));
    expect(plan.problems).toEqual(['TOP: We make it, and it has no active bill of materials.']);
    expect(plan.ready).toContain('DESK waits for TOP');
    expect(plan.late).toEqual(['30 DESK of S1/1, T+20, waits for TOP']);
  });

  it('EX-05-12: several warehouses, one place', async () => {
    await app.pin();
    if (!(await app.rows('erp_warehouse', { code: 'RETURNS' })).length) await app.newWarehouse('RETURNS');
    await app.good(app.warehouse('RETURNS', { planned: 'not_at_all' }));
    for (const [warehouse, quantity] of Object.entries({ MAIN: 5, SHOP: 7, RETURNS: 100 })) await app.holds({ PIN: quantity }, warehouse);
    await app.sold('S1', pin(20, { warehouse: 'SHOP', promised_on: T(10) }), by_hand);
    expect((await app.plans()).suggested).toEqual(['order 8 PIN for T+10 on T+5']);
    await app.good(app.warehouse('SHOP', { planned: 'by_itself' }));
    expect((await app.plans()).suggested).toEqual(['order 13 PIN for T+10 on T+5 in SHOP']);
  });

  it('EX-05-13: more reserved than there is', async () => {
    await app.pin();
    await app.holds({ PIN: 10 });
    await app.sold('S1', pin(10, { promised_on: T(20) }));
    await app.issue('MAIN', [{ item: 'PIN', quantity: 4 }], { reason: 'scrap' });
    expect((await app.plans()).suggested).toEqual(['order 4 PIN for T+20 on T+15']);
  });

  it('EX-05-14: dates that are missing or past', async () => {
    await app.pin();
    const long_ago = { order_date: T(-10) };
    await app.sold('S1', pin(3, { promised_on: T(-4) }), { ...by_hand, ...long_ago });
    await app.sold('S2', pin(2, { wanted_on: T(8) }), { ...by_hand, ...long_ago });
    await app.sold('S3', pin(1), { ...by_hand, ...long_ago });
    await app.bought('P1', pin(2, { expected_on: T(-1) }), long_ago);
    const plan = await app.plans();
    expect(plan.suggested).toEqual(['order 2 PIN for T on T', 'order 2 PIN for T+8 on T+3']);
    expect(plan.ready).toEqual(['PIN ready T+5, late by 5', 'PIN ready T+8']);
    expect(plan.late).toEqual(['1 PIN of S3/1, T, possible T+5', '3 PIN of S1/1, T-4, possible T+5']);
    await app.holds({ PIN: 10 });
    expect((await app.plans()).late).toEqual(['3 PIN of S1/1, T-4, possible T']);
  });
});

describe('What is on order', () => {
  it('EX-05-15, EX-05-16, EX-05-67: needed earlier, too early, and seen', async () => {
    await app.pin();
    await app.bought('P1', pin(20, { expected_on: T(15) }));
    await app.sold('S1', pin(20, { promised_on: T(10) }));
    const move = async (days: number) => app.good(app.pressTicked('erp_sales_order_line', 'erp_change_sales_dates', [app.of('S1/1')], 'sales', { promised_on: T(days) }));
    const plan = await app.plans();
    expect([plan.suggested, plan.messages, plan.late]).toEqual([[], ['P1/1 needed_earlier T+10'], ['20 PIN of S1/1, T+10, possible T+15']]);
    await move(22);
    expect((await app.plans()).messages).toEqual([]);
    await move(30);
    expect((await app.plans()).messages).toEqual(['P1/1 too_early T+30']);

    const [{ id }] = await app.rows('erp_plan_message');
    await app.good(app.pressTicked('erp_plan_message', 'erp_see_plan_messages', [id], 'purchasing'));
    expect((await app.plans()).messages).toEqual([]);
    app.on(1);
    expect((await app.plans()).messages).toEqual([]);
    await move(40);
    expect((await app.plans()).messages).toEqual(['P1/1 too_early T+40']);
  });

  it('EX-05-17, EX-05-18, EX-05-68: less needed, not needed, and two messages for one line', async () => {
    await app.pin({ in_multiples_of: 10 });
    await app.bought('P1', pin(40, { expected_on: T(15) }));
    await app.sold('S1', pin(23, { promised_on: T(20) }), by_hand);
    expect((await app.plans()).messages).toEqual(['P1/1 less_needed 30']);
    await app.holds({ PIN: 50 });
    expect((await app.plans()).messages).toEqual(['P1/1 not_needed']);

    await app.begin();
    await app.pin();
    await app.holds({ PIN: 5 });
    await app.sold('S1', [...pin(20, { promised_on: T(10) }), ...pin(10, { promised_on: T(20) })], by_hand);
    await app.bought('P1', pin(30, { expected_on: T(15) }));
    expect((await app.plans()).messages).toEqual(['P1/1 less_needed 25', 'P1/1 needed_earlier T+10']);

    for (const [needed, said] of [[97, []], [90, ['P1/1 less_needed 90']]] as const) {
      await app.begin();
      await app.pin();
      await app.bought('P1', pin(100, { expected_on: T(15) }));
      await app.sold('S1', pin(needed, { promised_on: T(15) }));
      expect((await app.plans()).messages).toEqual(said);
    }
  });

  it('EX-05-19: bought for somebody', async () => {
    await app.pin();
    await app.sold('S1', pin(10, { promised_on: T(20) }));
    await app.sold('S2', pin(4, { promised_on: T(10) }));
    await app.bought('P1', pin(12, { expected_on: T(8), sales_order_line: app.of('S1/1') }));
    const plan = await app.plans();
    expect([plan.suggested, plan.messages]).toEqual([['order 2 PIN for T+10 on T+5'], []]);
  });

  it('EX-05-20: drafts count', async () => {
    await first();
    await app.draftPurchase('P1', [{ item: 'LEG', quantity: 50, expected_on: T(15) }]);
    await app.asked('R1', [['LEG', 60, { needed_by: T(15) }]], { submitted: false });
    const plan = await app.plans();
    expect([plan.suggested, plan.messages]).toEqual([without(FIRST, 'LEG'), ['R1/1 less_needed 50']]);
  });

  it('EX-05-73: a draft that goes beyond its request', async () => {
    await app.pin();
    await app.asked('R1', [['PIN', 10, { needed_by: T(10) }]]);
    await app.draftPurchase('P1', pin(15, { expected_on: T(10), purchase_request_line: app.of('R1/1') }));
    await app.sold('S1', pin(15, { promised_on: T(10) }));
    const both = await app.plans();
    expect([both.suggested, both.messages, both.cover]).toEqual([[], [], { PIN: 0 }]);
    await app.good(app.call('purchasing', 'PATCH', `/data/erp_purchase_order_line/${app.of('P1/1')}`, { quantity: 10 }));
    const nothing = await app.plans();
    expect([nothing.suggested, nothing.messages, nothing.cover]).toEqual([['order 5 PIN for T+10 on T+5'], [], { PIN: 0 }]);
    await app.good(app.call('purchasing', 'PATCH', `/data/erp_purchase_order_line/${app.of('P1/1')}`, { quantity: 15 }));
    await app.asks('close', app.of('R1'));
    const closed = await app.plans();
    expect([closed.suggested, closed.messages, closed.cover]).toEqual([[], [], { PIN: 0 }]);
  });

  it('EX-05-110: a line added to a reopened order', async () => {
    await app.pin();
    await app.bought('P1', pin(10, { expected_on: T(15) }));
    await app.does('erp_purchase_order', 'erp_reopen_purchase_order', 'P1', 'purchasing');
    const added = await app.good(app.addOrderLine('purchase', app.of('P1'), { item: 'PIN', quantity: 5, expected_on: T(15) }));
    app.named('P1/2', (added.record ?? added).id);
    await app.sold('S1', pin(15, { promised_on: T(20) }));
    const before = await app.plans();
    expect([before.suggested, before.messages, before.cover]).toEqual([[], [], { PIN: 0 }]);
    await app.does('erp_purchase_order', 'erp_confirm_purchase_order', 'P1', 'purchasing');
    const after = await app.plans();
    expect([after.suggested, after.messages, after.cover]).toEqual([[], [], { PIN: 0 }]);
  });

  it('EX-05-111: a request ordered to two places', async () => {
    if (!(await app.rows('erp_warehouse', { code: 'YARD' })).length) await app.newWarehouse('YARD');
    await app.good(app.warehouse('YARD', { planned: 'not_at_all' }));
    await app.pin();
    await app.planned('LEG', { days_to_get_it: 10, in_multiples_of: 50 });
    await app.asked('R1', [['PIN', 10, { needed_by: T(15) }]]);
    const forIt = { purchase_request_line: app.of('R1/1'), expected_on: T(15) };
    await app.draftPurchase('P1', pin(10, { ...forIt, warehouse: 'YARD' }));
    await app.draftPurchase('P2', pin(10, forIt));
    await app.sold('S1', pin(25, { promised_on: T(20) }));
    for (const elsewhere of [10, 4, 14]) {
      await app.good(app.call('purchasing', 'PATCH', `/data/erp_purchase_order_line/${app.of('P1/1')}`, { quantity: elsewhere }));
      expect((await app.plans()).suggested, `${elsewhere} elsewhere`).toEqual(['order 15 PIN for T+20 on T+15']);
    }
    for (const name of ['P1', 'P2']) await app.good(app.call('purchasing', 'DELETE', `/data/erp_purchase_order/${app.of(name)}`));
    await app.draftPurchase('P3', [{ item: 'LEG', quantity: 10, ...forIt }]);
    await app.sold('S2', [{ item: 'LEG', quantity: 15, promised_on: T(20) }]);
    expect((await app.plans()).suggested).toEqual(['order 50 LEG for T+20 on T+10', 'order 15 PIN for T+20 on T+15']);
  });

  it('EX-05-117: half a piece on a draft', async () => {
    const ten = async () => {
      await app.pin();
      await app.sold('S1', pin(10, { promised_on: T(10) }));
    };
    const said = async () => {
      const { suggested, messages } = await app.plans();
      return [suggested, messages];
    };
    await ten();
    await app.asked('R1', [['PIN', 2.5, { needed_by: T(10) }]], { submitted: false });
    expect(await said()).toEqual([['order 8 PIN for T+10 on T+5'], []]);
    await app.good(app.call('employee', 'PATCH', `/data/erp_purchase_request_line/${app.of('R1/1')}`, { quantity: 3 }));
    expect(await said()).toEqual([['order 7 PIN for T+10 on T+5'], []]);

    await app.begin();
    await ten();
    await app.draftPurchase('P1', pin(2.5, { expected_on: T(10) }));
    expect(await said()).toEqual([['order 8 PIN for T+10 on T+5'], []]);

    await app.begin();
    await ten();
    const box = await app.create('masterData', 'erp_item_unit', { item: app.idOf('PIN'), unit: 'XBX', base_units_per_unit: 12 });
    await app.asked('R1', [['PIN', 1, { unit: 'XBX', needed_by: T(10) }]], { submitted: false });
    await app.good(app.call('masterData', 'DELETE', `/data/erp_item_unit/${box.id}`));
    expect(await said()).toEqual([['order 10 PIN for T+10 on T+5'], []]);

    // Two lines for 2.500025 and 2.499975: they are added up exactly.
    await app.begin();
    await ten();
    await app.create('masterData', 'erp_item_unit', { item: app.idOf('PIN'), unit: 'XBX', base_units_per_unit: 2.5 });
    await app.asked('R1', [1.00001, 0.99999].map((quantity) => ['PIN', quantity, { unit: 'XBX', needed_by: T(10) }]), { submitted: false });
    expect(await said()).toEqual([['order 5 PIN for T+10 on T+5'], []]);
    expect((await app.plans()).cover).toEqual({ PIN: 0 });
  });

  it('EX-05-129: more decimals than anybody reads', async () => {
    await app.pin();
    await app.sold('S1', pin(10, { promised_on: T(10) }));
    await app.create('masterData', 'erp_item_unit', { item: app.idOf('PIN'), unit: 'XPX', base_units_per_unit: 2.5 });
    await app.asked('R1', [['PIN', 1.00001, { unit: 'XPX', needed_by: T(1) }]], { submitted: false });
    const { suggested, messages, cover, rows: [suggestion] } = await app.plans();
    expect([suggested, messages, cover]).toEqual([['order 8 PIN for T+10 on T+5'], ['R1/1 too_early T+10'], { PIN: 0.50003 }]);
    const [{ order_number }] = await app.rows('erp_sales_order');
    expect(suggestion.what_for).toBe(`${order_number} · 1: 7.49998 on ${T(10)}`); // 7.499975, and not the 7 of an item without decimals
    const shown = await app.rows('erp_plan_message', {});
    expect(shown.map(({ kind, quantity }) => [kind, Number(quantity)])).toEqual([['too_early', 2.50003]]);

    // *Plan* on the page of the item shows each row rounded and adds up all decimals: two such drafts are 5.00005 together, not 5.00006.
    await app.asked('R2', [['PIN', 1.00001, { unit: 'XPX', needed_by: T(2) }]], { submitted: false });
    const { rows } = await app.good(app.press('erp_item', 'erp_plan_of_item', app.idOf('PIN'), 'purchasing'));
    expect(rows.slice(0, 3).map(({ comes, balance }: { comes: number; balance: number }) => [comes, balance])).toEqual([[0, 0], [2.50003, 2.50003], [2.50003, 5.00005]]);
  });
});
