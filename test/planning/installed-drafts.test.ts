import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { openInstalled, T, type Installed } from './installed';

/**
 * More examples of docs/stages/05/examples.md in the installed app, as in installed-examples.test.ts: drafts, work orders and minimums.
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

describe('Drafts and work orders', () => {
  it('EX-05-24, EX-05-65: drafts that nobody acts on', async () => {
    await app.begin({ ago: 16 });
    await first();
    await app.works('W1', 'DESK', 26, { released: false, start_on: T(18), due_on: T(20) });
    await app.draftPurchase('P1', [{ item: 'LEG', quantity: 100, expected_on: T(18) }, { item: 'BOARD', quantity: 20, expected_on: T(15) }]);
    const plan = await app.plans();
    expect([plan.suggested, plan.messages]).toEqual([without(FIRST, 'DESK', 'LEG', 'BOARD'), []]);
    app.on(8);
    expect((await app.plans()).messages).toEqual([]);
    app.on(9);
    expect((await app.plans()).messages).toEqual(['P1/1 still_a_draft T+8', 'P1/2 still_a_draft T+8']);
    const seen = (await app.rows('erp_plan_message')).map(({ id }) => id);
    await app.good(app.pressTicked('erp_plan_message', 'erp_see_plan_messages', seen, 'purchasing'));
    // EX-05-67: "marked as seen on T+9, is there again on T+16".
    app.on(15);
    expect((await app.plans()).messages).toEqual([]);
    app.on(16);
    vi.setSystemTime(Date.parse(`${T(16)}T02:00:00Z`)); // the run of the night, and *Seen* was pressed at noon
    // The tops cannot start on T+15 any more, so the boards are needed on T+16, and 7 days before that is T+9. The legs are still needed on T+18.
    expect((await app.plans()).messages).toEqual(['P1/1 still_a_draft T+8', 'P1/2 still_a_draft T+9']);
  });

  it('EX-05-66: a draft without a date', async () => {
    await app.pin();
    app.on(-2);
    await app.asked('R1', [['PIN', 60]], { submitted: false });
    app.on(0);
    await app.sold('S1', pin(60, { promised_on: T(4) }));
    for (const today of [0, 1]) {
      app.on(today);
      expect((await app.plans()).messages).toEqual(['R1/1 still_a_draft T-1']);
      const [{ day }] = await app.rows('erp_plan_message');
      expect(String(day).slice(0, 10)).toBe(T(3));
    }
    app.on(0);
    await app.good(app.pressTicked('erp_sales_order_line', 'erp_change_sales_dates', [app.of('S1/1')], 'sales', { promised_on: T(20) }));
    expect((await app.plans()).messages).toEqual(['R1/1 too_early T+20']);
  });

  it('EX-05-69: a work order that is half done', async () => {
    await app.desks();
    // What four desks need, and all the glue: 4 TOP, 16 LEG, 16 × 4 × 1.05 = 67.2, so 68 SCREW, and 10 × 0.05 GLUE.
    await app.holds({ TOP: 4, LEG: 16, SCREW: 68, GLUE: 0.5 });
    await app.works('W1', 'DESK', 10, { start_on: T(2), due_on: T(8) });
    const glue = await app.create('clerk', 'erp_material_issue', { work_order: app.of('W1'), kind: 'issue', warehouse: app.idOf('MAIN') });
    await app.create('clerk', 'erp_material_issue_line', { material_issue: glue.id, material: app.of('W1/4'), item: app.idOf('GLUE'), batch: app.idOf('L1'), quantity: 0.5 });
    await app.good(app.press('erp_material_issue', 'erp_post_material_issue', glue.id, 'clerk'));
    const [{ id: make }] = await app.rows('erp_work_order_operation', { work_order: app.of('W1') });
    await app.good(app.press('erp_work_order_operation', 'erp_report_operation', make, 'shopFloor', { good_quantity: 4 }));
    await app.issue('MAIN', [{ item: 'DESK', quantity: 4 }]);
    expect(await app.onHand()).toEqual({});
    await app.sold('S1', [{ item: 'DESK', quantity: 6, promised_on: T(8) }]);
    const plan = await app.plans();
    expect(plan.suggested).toEqual(['order 20 BOARD for T on T', 'order 50 LEG for T+2 on T', 'order 200 SCREW for T+2 on T', 'make 6 TOP for T+2 on T']);
    expect(plan.ready).toEqual(['BOARD ready T+7, late by 7', 'LEG ready T+10, late by 8', 'SCREW ready T+5, late by 3', 'TOP ready T+10, late by 8']);
    expect(plan.late).toEqual(['6 DESK of S1/1, T+8, possible T+16']);
  });

  it('EX-05-70: a work order entered by hand', async () => {
    await first();
    await app.works('W1', 'DESK', 26, { released: false, start_on: T(18), due_on: T(20), sales_order_line: app.of('S1/1') });
    expect((await app.plans()).suggested).toEqual(without(FIRST, 'DESK'));
  });

  it('EX-05-61, EX-05-76: a minimum never makes anything late', async () => {
    await app.desks();
    await app.minimum('DESK', 5);
    const plan = await app.plans();
    expect(plan.suggested).toEqual([
      'order 10 BOARD for T+7 on T', 'make 5 DESK for T+12 on T+10', 'order 2.5 GLUE for T+10 on T+6', 'order 50 LEG for T+10 on T', 'order 200 SCREW for T+5 on T', 'make 5 TOP for T+10 on T+7',
    ]);
    expect(plan.rows.map(({ late_by, minimum_only }) => [late_by ?? null, Boolean(minimum_only)])).toEqual(Array(6).fill([null, true]));
    await app.bought('P1', [{ item: 'LEG', quantity: 50, expected_on: T(30) }]);
    const slow = await app.plans();
    expect([slow.ready[1], slow.messages]).toEqual(['DESK ready T+32', []]);
  });

  it('EX-05-72, EX-05-79: two levels in one place, and a minimum that serves a customer too', async () => {
    await app.pin();
    await app.minimum('PIN', 10);
    await app.minimum('PIN', 5, 'SHOP');
    await app.holds({ PIN: 4 });
    await app.holds({ PIN: 8 }, 'SHOP');
    expect((await app.plans()).suggested).toEqual(['order 3 PIN for T+5 on T']);

    await app.begin();
    await app.pin({ in_multiples_of: 50 });
    await app.minimum('PIN', 10);
    await app.sold('S1', pin(30, { promised_on: T(10) }));
    const plan = await app.plans();
    expect([plan.suggested, plan.rows.map(({ minimum_only }) => Boolean(minimum_only))]).toEqual([['order 50 PIN for T+5 on T'], [false]]);
  });

  it('EX-05-94: rework that waits for a purchase order', async () => {
    await app.pin();
    // "A work order that is released makes 10 PIN out of 10 PIN: start on T+2, due on T+4."
    await app.works('W1', 'PIN', 10, { start_on: T(2), due_on: T(4), materials: [['PIN', 1]] });
    await app.bought('P1', pin(10, { expected_on: T(6) }));
    await app.sold('S1', pin(10, { promised_on: T(10) }));
    const plan = await app.plans();
    expect([plan.suggested, plan.problems, plan.messages, plan.late]).toEqual([[], [], ['P1/1 needed_earlier T+2'], []]);
    await app.good(app.pressTicked('erp_sales_order_line', 'erp_change_sales_dates', [app.of('S1/1')], 'sales', { promised_on: T(7) }));
    expect((await app.plans()).late).toEqual(['10 PIN of S1/1, T+7, possible T+8']);

    // The fourth case.
    await app.begin();
    await app.pin();
    await app.works('W1', 'PIN', 10, { start_on: T(2), due_on: T(4), materials: [['PIN', 1]] });
    await app.sold('S1', pin(10, { promised_on: T(10) }));
    const alone = await app.plans();
    const [{ order_number }] = await app.rows('erp_work_order');
    expect(alone.suggested).toEqual(['order 10 PIN for T+10 on T+5']);
    expect(alone.problems).toEqual([`PIN: These work orders wait for their own product: ${order_number}.`]);
    await app.draftPurchase('P1', pin(10, { expected_on: T(10) }));
    const fed = await app.plans();
    expect([fed.suggested, fed.problems, fed.late]).toEqual([[], [], ['10 PIN of S1/1, T+10, possible T+12']]);
  });

  it('EX-05-106: rework fed from another place', async () => {
    await app.good(app.warehouse('SHOP', { planned: 'by_itself' }));
    await app.pin();
    await app.holds({ PIN: 10 }, 'SHOP');
    const rework = { start_on: T(2), due_on: T(4) };
    await app.works('W1', 'PIN', 10, { ...rework, materials: [['PIN', 1, 'MAIN']] });
    await app.works('W2', 'PIN', 10, { ...rework, materials: [['PIN', 1, 'SHOP']] });
    await app.bought('P1', pin(10, { expected_on: T(30) }));
    await app.sold('S1', pin(20, { promised_on: T(60) }));
    const plan = await app.plans();
    expect([plan.suggested, plan.problems, plan.late]).toEqual([[], [], []]);
    expect(plan.messages).toEqual(['P1/1 too_early T+60', 'W1 too_early T+60', 'W2 needed_earlier T+2']);
  });

  it('EX-05-107: a circle over two places', async () => {
    await app.good(app.warehouse('SHOP', { planned: 'by_itself' }));
    await app.pin();
    const rework = { start_on: T(2), due_on: T(4) };
    await app.works('W2', 'PIN', 10, { ...rework, materials: [['PIN', 1, 'SHOP']] });
    await app.works('W3', 'PIN', 10, { ...rework, materials: [['PIN', 1, 'MAIN']], product_warehouse: app.idOf('SHOP') });
    await app.bought('P1', pin(10, { expected_on: T(30) }));
    await app.sold('S1', pin(10, { promised_on: T(60) }));
    const plan = await app.plans();
    expect([plan.suggested, plan.problems, plan.late]).toEqual([[], [], []]);
    expect(plan.messages).toEqual(['P1/1 needed_earlier T+2', 'W2 too_early T+60', 'W3 needed_earlier T+2']);

    // The second case: nothing is bought.
    await app.does('erp_purchase_order', 'erp_close_purchase_order', 'P1', 'purchasing');
    const round = await app.plans();
    expect(round.suggested).toEqual(['order 10 PIN for T+60 on T+55']);
    const [two, three] = await Promise.all(['W2', 'W3'].map(async (name) => (await app.rows('erp_work_order', { id: app.of(name) }))[0].order_number));
    expect(round.problems.join()).toContain('These work orders wait for their own product: ');
    for (const number of [two, three]) expect(round.problems.join()).toContain(number);
  });
});
