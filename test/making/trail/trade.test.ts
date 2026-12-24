import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../../fixtures/stock-company';
import { openTrail, type Trail } from './trail';

/**
 * Rule 123 with the deliveries, returns and receipts of stage 2, worked out by hand: the second calculation follows a batch through stock movements only.
 * PANEL is made from glue and delivered on an order of NORTH.
 */
describe('Where a batch went by orders of customers, and what is in it by orders to suppliers', () => {
  let shop: Trail;
  beforeAll(async () => {
    shop = await openTrail();
  });
  afterAll(() => shop?.close());
  beforeEach(async () => {
    await shop.empty();
    await shop.batch('GLUE', 'L1');
  });
  afterEach(async () => {
    await shop.addsUp();
    await shop.workAddsUp();
    await shop.ordersAddUp();
  });

  const bought = async (quantity: number) => {
    const order = await shop.confirmed('purchase', { with: 'PAINTCO', lines: [{ item: 'GLUE', quantity }] });
    return shop.received({ with: 'PAINTCO', lines: [{ for: order.lines[0], quantity, batch: 'L1' }] });
  };
  /** 10 PANEL in batch P1, from 2 GLUE of L1. Answers the number of the work order. */
  const panels = async () => {
    const { id, number } = await shop.without('PANEL', 10, [{ item: 'GLUE', base_quantity: 0.2 }]);
    await shop.hands(id, ['GLUE', 2, 'L1']);
    await shop.makes(id, 10, 'P1');
    return number;
  };
  const row = { date: day(), item: 'PANEL', batch: 'P1' };

  it('names the customer of a delivery, less what came back, and nobody when all of it did', async () => {
    await bought(10);
    await panels();
    const { line } = await shop.sold(10, { lines: [{ item: 'PANEL', quantity: 10 }] });
    const send = (quantity: number) => shop.delivered({ with: 'NORTH', lines: [{ for: line, quantity, batch: 'P1' }] });
    const [first, second, third] = [await send(4), await send(2), await send(1)];
    await shop.reversed('sales', third);
    const north = { ...row, party: 'North' };
    expect((await shop.where('L1')).sold).toEqual([{ ...north, quantity: '4', document: first.number }, { ...north, quantity: '2', document: second.number }]);
    const back = await shop.cameBack('sales', first, shop.some(first, 1));
    await shop.cameBack('sales', second);
    expect((await shop.where('L1')).sold).toEqual([{ ...north, quantity: '3', document: first.number }]);
    // Asked of the panel itself, which no order used.
    expect(await shop.where('P1')).toEqual({ orders: [], sold: [{ ...north, quantity: '3', document: first.number }] });
    // A return that somebody has only begun has brought nothing back, and one that was reversed did not either.
    await shop.draftReturn('sales', first, shop.some(first, 2));
    await shop.reversed('sales', back);
    expect((await shop.where('P1')).sold).toEqual([{ ...north, quantity: '4', document: first.number }]);
  });

  it('names the supplier of a receipt, in full also when some of it went back, and not one that was reversed', async () => {
    const [receipt, wrong] = [await bought(10), await bought(5)];
    await shop.reversed('purchase', wrong);
    const number = await panels();
    await shop.cameBack('purchase', receipt, shop.some(receipt, 3));
    const came = { date: day(), party: 'Paintco', item: 'GLUE', batch: 'L1', quantity: '10', document: receipt.number };
    expect(await shop.what('P1')).toEqual({
      orders: [['1', number, 'GLUE', 'L1', '2', null], ['1', number, 'PANEL', 'P1', null, '10']],
      received: { purchase: [came] },
    });
    expect(await shop.what('L1')).toEqual({ orders: [], received: { purchase: [came] } });
  });
});
