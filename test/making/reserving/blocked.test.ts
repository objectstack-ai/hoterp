import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../../fixtures/stock-company';
import { openReservingForWork, type ReservingForWork } from './acts';

/** Rules 124 to 126 of docs/stages/04/design.md with rule 215 of docs/stages/06-quality/design.md: a work order reserves nothing of a blocked batch. */
describe('Work orders that reserve while batches are blocked', () => {
  let shop: ReservingForWork;
  beforeAll(async () => {
    shop = await openReservingForWork();
  });
  afterAll(() => shop?.close());
  beforeEach(async () => {
    await shop.begin();
    for (const batch of ['L1', 'L2']) await shop.batch('GLUE', batch, day(30));
  });
  afterEach(async () => {
    await shop.addsUp();
    await shop.workAddsUp();
    await shop.orders.ordersAddUp();
  });
  const comes = (batch: string, quantity: number) => shop.receive('MAIN', [{ item: 'GLUE', batch, quantity }]);
  const press = async (action: 'block' | 'unblock', batch: string) =>
    expect(await shop.call('qualityManager', 'POST', `/actions/erp_batch/erp_${action}_batch/${shop.idOf(batch)}`, { params: action === 'block' ? { why: 'It does not dry' } : {} })).toMatchObject({ ok: true });
  /** 100 desks need 5 litres of glue. */
  const glue = (order: string) => shop.at(order, 'GLUE');

  it('Release, Reserve and the job every ten minutes reserve what is not blocked, and the rest once it is unblocked', async () => {
    await comes('L1', 4);
    await comes('L2', 1);
    await press('block', 'L1');
    const { id } = await shop.released('DESK', 100);
    expect(await glue(id)).toBe(1);
    await shop.tryReserve(id);
    await shop.shareOut();
    expect(await glue(id)).toBe(1);
    await press('unblock', 'L1');
    await shop.shareOut();
    expect(await glue(id)).toBe(5);
  });

  it('what was reserved stays so, and what comes in goes to nobody else', async () => {
    await comes('L1', 5);
    const [a, b] = [await shop.released('DESK', 100, { start_on: day(2) }), await shop.released('DESK', 100, { start_on: day(1) })];
    await press('block', 'L1');
    await comes('L2', 3);
    await shop.shareOut();
    expect([await glue(a.id), await glue(b.id)]).toEqual([5, 0]);
    expect(await shop.sells('GLUE', 1, 'L2')).toMatchObject({ code: 'RESERVED_FOR_OTHERS', message: expect.stringContaining(a.number) });
    await shop.issues.issued(a.id, [{ item: 'GLUE', batch: 'L2', quantity: 3 }]);
    expect([await glue(a.id), await shop.at(a.id, 'GLUE', 'still_needed')]).toEqual([2, 2]);
  });

  it('what was bought for a material is not reserved for it when its batch is blocked, and its reversal finds nothing to give back', async () => {
    const { id } = await shop.released('DESK', 100);
    const bought = await shop.orders.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'GLUE', quantity: 8, price: 1, work_order_material: (await shop.material(id, 'GLUE')).id }] } as never);
    await shop.orders.did('purchase', 'confirm', bought);
    const receive = async (batch: string, quantity: number) => {
      const receipt = await shop.orders.received({ with: 'MILL', lines: [{ for: bought.lines[0], quantity, batch }] });
      return { receipt, reserved: await glue(id) };
    };
    await press('block', 'L1');
    const [bad, good] = [await receive('L1', 4), await receive('L2', 2)];
    expect([bad.reserved, good.reserved]).toEqual([0, 2]);
    await shop.orders.reversed('purchase', bad.receipt);
    expect(await glue(id)).toBe(2);
    await shop.orders.reversed('purchase', good.receipt);
    expect(await glue(id)).toBe(0);
  });

  it('an issue that is reversed brings a blocked batch back, and nothing of it is reserved again', async () => {
    await comes('L1', 5);
    const { id } = await shop.released('DESK', 100);
    const issue = await shop.issues.issued(id, [{ item: 'GLUE', batch: 'L1', quantity: 5 }]);
    await press('block', 'L1');
    expect(await shop.issues.reverse(issue)).not.toHaveProperty('code');
    await shop.shareOut();
    expect([await glue(id), await shop.at(id, 'GLUE', 'still_needed'), (await shop.onHand())['GLUE L1 MAIN']]).toEqual([0, 5, 5]);
  });
});
