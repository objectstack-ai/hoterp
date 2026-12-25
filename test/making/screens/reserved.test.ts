import assert from 'node:assert/strict';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FULL } from '../work-orders/jobs';
import { openPlanning, type Planning } from './planning';

// Rule 42 for the four postings of production, which card 232 asks for: what customers have reserved is not taken from them, and where more is reserved than there is, that is
// on *Reserved beyond stock*. A posting that brings goods back is never stopped by it, because it takes none.
describe('Production leaves alone what customers have reserved', () => {
  let shop: Planning;
  beforeAll(async () => {
    shop = await openPlanning();
  });
  afterAll(() => shop?.close());
  beforeEach(() => shop.start());
  afterEach(async () => {
    await shop.addsUp();
    await shop.workAddsUp();
  });
  /** *Reserved beyond stock*: item, warehouse, usable, reserved. */
  const beyond = async (): Promise<string[]> => {
    const { ok, message, data } = await shop.call('sales', 'POST', '/actions/erp_sales_order_line/erp_reserved_beyond_stock', { params: {} });
    assert.ok(ok, message);
    return data.beyond.map(({ item, warehouse, usable, reserved }: Record<string, string>) => [item, warehouse, usable, reserved].join(' '));
  };
  const legs = (quantity: number) => [{ item: 'LEG', quantity }];

  it('a report takes only what is free, and what it then owes is on the order', async () => {
    await shop.holds({ ...FULL, LEG: 50 });
    await shop.reservedFor('LEG', 45);
    const { id } = await shop.released('DESK', 10);
    expect(await shop.report(id, 10, 2)).toMatchObject({ ok: false, code: 'MATERIALS_MISSING', message: expect.stringContaining('Not enough LEG in MAIN: 8 needed, 5 can be taken.') });
    await shop.did(id, 10, 2, 0, { report_anyway: true });
    expect([(await shop.onHand())['LEG MAIN'], (await shop.of(id, 'owed_quantity')).LEG, await beyond()]).toEqual([45, 3, []]);
  });

  it('the reversal of a report does not take back a product that was promised since', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    await shop.did(id, 10, 10);
    const made = await shop.did(id, 20, 6);
    const { number } = await shop.reservedFor('DESK', 4);
    expect(await shop.reverse(made.id)).toMatchObject({ ok: false, code: 'RESERVED_FOR_OTHERS', message: `6 DESK cannot leave MAIN: 6 can be used there, and 4 are reserved for ${number}.` });
    expect([(await shop.onHand())['DESK MAIN'], await beyond()]).toEqual([6, []]);
    // Goods that are free may go: four more are made, and then there is enough for both.
    await shop.did(id, 20, 4);
    expect(await shop.reverse(made.id)).toMatchObject({ ok: true });
    expect([(await shop.onHand())['DESK MAIN'], await beyond()]).toEqual([4, []]);
  });

  it('a return of materials is posted while more is reserved than there is, and is not reversed once it is reserved', async () => {
    await shop.holds({ ...FULL, LEG: 100 });
    const { id } = await shop.released('DESK', 10);
    await shop.issues.issued(id, legs(50));
    const { number } = await shop.reservedFor('LEG', 45);
    await shop.issue('MAIN', legs(20), { reason: 'scrap' });
    expect(await beyond()).toEqual(['LEG MAIN 30 45']);
    await shop.issues.returned(id, legs(5));
    expect(await beyond()).toEqual(['LEG MAIN 35 45']);
    const back = await shop.issues.returned(id, legs(12));
    expect(await beyond()).toEqual([]);
    expect(await shop.issues.reverse(back)).toMatchObject({ code: 'RESERVED_FOR_OTHERS', message: `12 LEG cannot leave MAIN: 47 can be used there, and 45 are reserved for ${number}.` });
    expect([(await shop.onHand())['LEG MAIN'], (await shop.of(id, 'returned_quantity')).LEG]).toEqual([47, 17]);
  });

  it('the reversal of an issue is posted while more is reserved than there is, and what is still missing stays on the list', async () => {
    await shop.holds({ ...FULL, LEG: 100 });
    const { id } = await shop.released('DESK', 10);
    const [first, second] = [await shop.issues.issued(id, legs(10)), await shop.issues.issued(id, legs(40))];
    await shop.reservedFor('LEG', 45);
    await shop.issue('MAIN', legs(20), { reason: 'scrap' });
    expect(await shop.issues.reverse(first)).not.toHaveProperty('code');
    expect(await beyond()).toEqual(['LEG MAIN 40 45']);
    expect(await shop.issues.reverse(second)).not.toHaveProperty('code');
    expect([(await shop.onHand())['LEG MAIN'], await beyond()]).toEqual([80, []]);
  });
});
