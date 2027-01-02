import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { countroom, type Countroom } from '../../counts/countroom';
import { UNITS } from '../../fixtures/stock-company';
import { BILL_OF_DESK, FULL } from '../work-orders/jobs';
import { day, openIssues, type Issues } from './issues';

/** Rules 6 and 121 for issues and returns: goods that were counted, or have gone on. The examples say them of reports, whose own card tests them as they stand. */
describe('Issues and returns beside counts and other movements', () => {
  let shop: Issues;
  let counts: Countroom;
  beforeAll(async () => {
    shop = await openIssues();
    counts = countroom({ ...shop, post: shop.tryPostMovement } as unknown as Parameters<typeof countroom>[0]) as Countroom;
  });
  afterAll(() => shop?.close());
  beforeEach(async () => {
    await shop.empty();
    await shop.activeBill(BILL_OF_DESK);
    await shop.holds(FULL);
  });
  afterEach(async () => {
    await shop.addsUp();
    await shop.workAddsUp();
  });
  const legs = (quantity: number) => [{ item: 'LEG', quantity }];

  it('EX-04-48 a count and a reversed issue', async () => {
    const { id } = await shop.released('DESK', 10);
    const issue = await shop.issued(id, legs(40));
    const count = await counts.loaded();
    await counts.enter(count.id, 'LEG', 960);
    expect(await shop.reverse(issue)).not.toHaveProperty('code');
    expect(await counts.postCount(count.id)).toMatchObject({ ok: false, code: 'COUNT_AGAIN', message: expect.stringContaining('LEG') });
    expect((await shop.onHand())['LEG MAIN']).toBe(1000);
  });

  it('EX-04-48 in the other case something is issued for another order after the counting', async () => {
    const { id } = await shop.released('DESK', 10);
    await shop.issued(id, legs(40));
    const count = await counts.loaded();
    await counts.enter(count.id, 'LEG', 960);
    await shop.issued((await shop.released('DESK', 1)).id, legs(4));
    expect(await counts.postCount(count.id)).toMatchObject({ ok: true });
    expect(await counts.corrections(count.id)).toEqual({});
    expect((await shop.onHand())['LEG MAIN']).toBe(956);
  });

  it('rule 121: what was posted late or reversed names the goods that were counted since', async () => {
    await shop.receive('MAIN', legs(10), { date: day(-5) }); // so that there were some yesterday
    const { id } = await shop.released('DESK', 10);
    const early = await shop.issued(id, legs(40));
    const count = await counts.loaded();
    await counts.enter(count.id, 'LEG', 970);
    expect(await counts.postCount(count.id)).toMatchObject({ ok: true });

    const today = await shop.post(await shop.draftIssue(id, { lines: legs(1) }));
    expect(today.outcome).toBeUndefined();
    const told = { outcome: 'count_again', count_again: `LEG @ MAIN (${count.number})` };
    expect(await shop.post(await shop.draftIssue(id, { date: day(-1), lines: legs(1) }))).toMatchObject(told);
    expect(await shop.post(await shop.draftIssue(id, { kind: 'return', date: day(-1), lines: legs(1) }))).toMatchObject(told);
    expect(await shop.reverse(early)).toMatchObject(told);
    expect((await shop.onHand())['LEG MAIN']).toBe(1009);
  });

  it('rule 42: what is reserved for a customer is neither offered nor issued', async () => {
    const { id } = await shop.released('DESK', 100, { reserve_stock: 'by_hand' }); // 5 of glue, issued by hand, and nothing reserved for it
    const [{ id: sales_order }] = await shop.stack.seed('erp_sales_order', [{ customer: shop.idOf('NORTH'), currency: 'USD', status: 'confirmed' }]);
    const reserve = (quantity: number) => ({ item: shop.idOf('GLUE'), warehouse: shop.idOf('MAIN'), quantity, unit: UNITS.kilogram, base_unit: UNITS.kilogram, reserved_quantity: quantity });
    await shop.stack.seed('erp_sales_order_line', [{ sales_order, ...reserve(97) }]);

    const offered = await shop.issueMaterials(id);
    expect(offered).toMatchObject({ outcome: 'partly', missing: 'GLUE 2 (MAIN)' });
    expect((await shop.linesOf(offered.id)).map(([, item, , quantity]) => [item, quantity])).toEqual([['GLUE', 3]]);
    expect(await shop.fillIn(offered.id)).not.toHaveProperty('code');
    expect(await shop.post(offered.id)).not.toHaveProperty('code');
    expect(await shop.issueMaterials(id)).toMatchObject({ code: 'NOTHING_TO_ISSUE', message: 'These materials are not in the stock, or are reserved for other orders: GLUE 2 (MAIN).' });
    const more = await shop.draftIssue(id, { lines: [{ item: 'GLUE', batch: 'L1', quantity: 1 }] });
    expect(await shop.post(more)).toMatchObject({ code: 'RESERVED_FOR_OTHERS', message: expect.stringContaining('GLUE cannot leave MAIN') });
    expect((await shop.issue(more)).status).toBe('draft');
    expect((await shop.onHand())['GLUE L1 MAIN']).toBe(97);
  });

  it('EX-04-46 what came back has gone on', async () => {
    const { id } = await shop.released('DESK', 10);
    await shop.issued(id, legs(1000));
    const back = await shop.returned(id, legs(10));
    await shop.issued((await shop.released('DESK', 2)).id, legs(8));
    expect(await shop.reverse(back)).toMatchObject({ code: 'NOT_ENOUGH_STOCK', message: expect.stringContaining('LEG') });
    expect((await shop.onHand())['LEG MAIN']).toBe(2);
    expect((await shop.issue(back)).status).toBe('posted');
  });
});
