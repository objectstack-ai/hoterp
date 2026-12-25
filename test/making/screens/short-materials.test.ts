import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../../fixtures/stock-company';
import { FULL } from '../work-orders/jobs';
import { openPlanning, type Planning } from './planning';

// *Words used here* and *Screens* of docs/stages/04/design.md: still needed, what is there for it, short. The numbers are worked out by hand from the bill of DESK:
// 1 TOP, 4 LEG, 16 SCREW with 5 % waste and 0.05 GLUE each. test/making/reports/stories.test.ts compares both lists with the second calculation.
describe('What is short for work orders', () => {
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

  describe('Check Materials', () => {
    it('shows for each material what is still needed, what is there for it and what is short', async () => {
      await shop.holds({ ...FULL, LEG: 30 });
      const { id } = await shop.released('DESK', 10);
      expect(await shop.check(id)).toEqual(['TOP 10 10 0 MAIN', 'LEG 40 30 10 MAIN', 'SCREW 168 168 0 MAIN', 'GLUE 0.500 0.500 0.000 MAIN']);
      await shop.did(id, 10, 6);
      expect(await shop.check(id)).toEqual(['TOP 4 4 0 MAIN', 'LEG 16 6 10 MAIN', 'SCREW 67 67 0 MAIN', 'GLUE 0.500 0.500 0.000 MAIN']);
      await shop.issues.issued(id, [{ item: 'GLUE', batch: 'L1', quantity: 0.2 }]);
      expect((await shop.check(id))[3]).toBe('GLUE 0.300 0.300 0.000 MAIN');
    });

    it('two lines of one item share what is there, the first line first', async () => {
      await shop.holds({ LEG: 30 });
      const { id } = await shop.released('DESK', 10, { bill: null, lines: [{ item: 'LEG', base_quantity: 2 }, { item: 'LEG', base_quantity: 3 }] });
      expect(await shop.check(id)).toEqual(['LEG 20 20 0 MAIN', 'LEG 30 10 20 MAIN']);
    });

    it('what customers have reserved is not there, and neither is what has expired', async () => {
      await shop.holds({ ...FULL, LEG: 50, GLUE: 0.3 });
      await shop.batch('GLUE', 'OLD', day(-1));
      await shop.receive('MAIN', [{ item: 'GLUE', quantity: 5, batch: 'OLD' }]);
      await shop.reservedFor('LEG', 45);
      const { id } = await shop.released('DESK', 10);
      expect(await shop.check(id)).toEqual(['TOP 10 10 0 MAIN', 'LEG 40 5 35 MAIN', 'SCREW 168 168 0 MAIN', 'GLUE 0.500 0.300 0.200 MAIN']);
    });

    it('what one order has reserved is not there for the next, and two that reserve by hand are told of the same goods', async () => {
      await shop.holds({ ...FULL, LEG: 40 });
      const both = async (others: Record<string, unknown>) => {
        const [one, other] = [await shop.released('DESK', 10, others), await shop.released('DESK', 10, others)];
        return [(await shop.check(one.id))[1], (await shop.check(other.id))[1]];
      };
      expect(await both({ reserve_stock: 'by_hand' })).toEqual(['LEG 40 40 0 MAIN', 'LEG 40 40 0 MAIN']);
      expect(await both({})).toEqual(['LEG 40 40 0 MAIN', 'LEG 40 0 40 MAIN']);
    });

    it('tells of a draft what it would need, also without a warehouse, and of a reopened order what it still needs', async () => {
      await shop.holds({ ...FULL, LEG: 30 });
      const { id } = await shop.draft('DESK', 10);
      expect((await shop.check(id))[1]).toBe('LEG 40 30 10 MAIN');
      const nowhere = await shop.draft('DESK', 10, { material_warehouse: null });
      expect((await shop.check(nowhere.id))[1]).toBe('LEG 40 0 40 ');
      await shop.release(id);
      await shop.did(id, 10, 6);
      await shop.reopen(id);
      await shop.edit('erp_work_order', id, { quantity: 20 });
      expect((await shop.check(id))[1]).toBe('LEG 16 6 10 MAIN');
    });
  });

  describe('Short Materials', () => {
    it('adds up all released orders by item and warehouse, and names the orders, the first due first', async () => {
      await shop.holds({ ...FULL, LEG: 60, SCREW: 100 });
      await shop.receive('SHOP', [{ item: 'LEG', quantity: 7 }]);
      const [none, late, soon] = [await shop.released('DESK', 5), await shop.released('DESK', 10, { due_on: day(9) }), await shop.released('DESK', 2, { due_on: day(3) })];
      const elsewhere = await shop.released('DESK', 10, { bill: null, lines: [{ item: 'LEG', base_quantity: 1, warehouse: 'SHOP' }] });
      // 17 desks: 68 legs, and 84 + 168 + 34 screws, because every order rounds its own waste up.
      expect(await shop.short()).toEqual([
        `LEG 68 60 8 MAIN ${soon.number} ${late.number} ${none.number}`, `LEG 10 7 3 SHOP ${elsewhere.number}`, `SCREW 286 100 186 MAIN ${soon.number} ${late.number} ${none.number}`,
      ]);
    });

    it('counts no draft, no reopened, finished or cancelled order', async () => {
      await shop.draft('DESK', 10);
      const [reopened, finished, cancelled] = [await shop.released('DESK', 10), await shop.released('DESK', 10), await shop.released('DESK', 10)];
      expect((await shop.short()).map((row) => row.split(' ').slice(0, 4).join(' '))).toEqual(['GLUE 1.500 0.000 1.500', 'LEG 120 0 120', 'SCREW 504 0 504', 'TOP 30 0 30']);
      await shop.reopen(reopened.id);
      await shop.finish(finished.id);
      expect((await shop.tryCancel(cancelled.id)).ok).toBe(true);
      expect(await shop.short()).toEqual([]);
    });

    it('leaves out what customers have reserved, and names six orders as five and a sign', async () => {
      await shop.holds({ ...FULL, LEG: 50 });
      const sold = await shop.reservedFor('LEG', 45);
      const orders = [];
      for (let i = 0; i < 6; i++) orders.push(await shop.released('DESK', 1));
      expect(await shop.short()).toEqual([`LEG 24 5 19 MAIN ${orders.slice(0, 5).map(({ number }) => number).join(' ')} …`]);
      await shop.freed(sold);
      expect(await shop.short()).toEqual([]);
    });
  });

  // Card 232: the goods are there, so nobody has to buy them. Somebody has to talk to whoever sold them.
  describe('Release says whether a material is missing or reserved', () => {
    const says = async (quantity: number, others: Record<string, unknown> = {}) => {
      const order = await shop.draft('DESK', quantity, others);
      const { ok, data } = await shop.tryRelease(order.id);
      expect(ok).toBe(true);
      const { short, ...answer } = data ?? {};
      return { ...answer, ...(short ? { short: short.map((one: Record<string, unknown>) => [one.line, one.item, one.quantity].join(' ')) } : {}) };
    };

    it('EX-04-91 the legs are there, but reserved', async () => {
      await shop.holds({ ...FULL, LEG: 50 });
      await shop.reservedFor('LEG', 45);
      expect(await says(10)).toEqual({ outcome: 'reserved', reserved: 'LEG 35 (MAIN)', short: ['2 LEG 35'] });
    });

    it('one part is missing and the other reserved', async () => {
      await shop.holds({ ...FULL, LEG: 50 });
      await shop.reservedFor('LEG', 45);
      expect(await says(20)).toEqual({ outcome: 'short_reserved', missing: 'LEG 30 (MAIN)', reserved: 'LEG 45 (MAIN)', short: ['2 LEG 75'] });
    });

    it('nothing is reserved', async () => {
      await shop.holds({ ...FULL, LEG: 50 });
      expect(await says(20, { reserve_stock: 'by_hand' })).toEqual({ outcome: 'short', missing: 'LEG 30 (MAIN)', short: ['2 LEG 30'] });
      expect(await says(12)).toEqual({});
      // Now all but two are reserved for that work order.
      expect(await says(10)).toEqual({ outcome: 'reserved', reserved: 'LEG 38 (MAIN)', short: ['2 LEG 38'] });
    });

    it('what is reserved beyond the stock is missing', async () => {
      await shop.holds({ ...FULL, LEG: 50 });
      await shop.reservedFor('LEG', 45);
      await shop.issue('MAIN', [{ item: 'LEG', quantity: 30 }], { reason: 'scrap' });
      expect(await says(10)).toEqual({ outcome: 'short_reserved', missing: 'LEG 20 (MAIN)', reserved: 'LEG 20 (MAIN)', short: ['2 LEG 40'] });
    });
  });
});
