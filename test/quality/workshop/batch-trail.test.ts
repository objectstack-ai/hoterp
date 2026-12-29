import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { converting } from '../../conversions/conversion-room';
import { day } from '../../fixtures/stock-company';
import { issueRoom } from '../../making/issues/issues';
import type { Came, Went } from '../../making/trail/trail';
import { openShop, type Shop } from './shop';

const done = { ok: true };
type Rows = Record<string, string | null>[];
type Listed = Omit<Went & Came, 'orders'> & { orders: Rows; inspected?: Rows; to_inspect?: Rows };

/** What docs/stages/06-quality/design.md, *What changes in the earlier stages*, makes of rule 123: *made* is what came into stock, and *What Is in It* shows the inspections. Worked out by hand. */
describe('A batch of which pieces wait for inspection or are held', () => {
  let shop: Shop;
  let issues: ReturnType<typeof issueRoom>;
  beforeAll(async () => {
    shop = await openShop();
    issues = issueRoom(shop);
  });
  afterAll(() => shop?.close());
  beforeEach(async () => {
    await shop.empty();
    for (const product of ['PAINT', 'DESK']) await shop.inspectsMade(product, null);
    await shop.batch('GLUE', 'L1');
    await shop.receive('MAIN', [{ item: 'GLUE', quantity: 10, batch: 'L1' }]);
    // Glue is inspected when it comes.
    const [{ id }] = await shop.inspections.inspections({ batch: shop.idOf('L1') });
    expect(await shop.inspections.finish(id)).toMatchObject(done);
  });
  afterEach(async () => {
    await shop.addsUp();
    await shop.workAddsUp();
    await shop.inspections.waitsAddUp();
  });

  const listed = async (action: string, batch: string): Promise<Listed> => {
    const { ok, message, data } = await shop.press('erp_batch', action, shop.idOf(batch), 'production');
    expect(ok, message).toBe(true);
    return data.result ?? data;
  };
  const where = (batch: string) => listed('erp_where_did_it_go', batch);
  const what = (batch: string) => listed('erp_what_is_in_it', batch);
  /** Used, made, waiting and held of an item on the list. */
  const of = ({ orders }: Listed, item: string) => orders.filter((row) => row.item === item).map(({ used, made, waiting, held }) => [used, made, waiting, held]);
  /** 10 of `product` from 1 GLUE of L1, inspected when it is made. */
  const makes = async (product: string, batch_number?: string) => {
    await shop.inspectsMade(product);
    const order = await shop.released(product, 10, { bill: null, lines: [{ item: 'GLUE', base_quantity: 0.1, how_taken: 'by_hand' }] });
    await issues.issued(order.id, [{ item: 'GLUE', quantity: 1, batch: 'L1' }]);
    const report = await shop.did(order.id, 10, 10, 0, batch_number ? { batch_number } : {});
    await shop.batchesOf('PAINT');
    const [{ id: inspection, inspection_number }] = await shop.lookedAt(order.id, 10);
    return { ...order, report, inspection, inspection_number };
  };
  const reject = async (inspection: string, rejected: number) => {
    const { data, ...answer } = await shop.inspections.finish(inspection, { rejected, reason: 'work' });
    expect(answer).toMatchObject(done);
    return data.hold_id as string;
  };

  it('counts as made what came into stock, and shows beside it what waits and what is held', async () => {
    const { number, inspection, inspection_number, report } = await makes('PAINT', 'A');
    expect((await where('L1')).orders).toEqual([
      { level: '1', order: number, item: 'GLUE', batch: 'L1', used: '1', made: null, waiting: null, held: null },
      { level: '1', order: number, item: 'PAINT', batch: 'A', used: null, made: null, waiting: '10', held: null },
    ]);
    const { orders, inspected, to_inspect } = await what('A');
    expect(orders.map(({ item, used, waiting }) => [item, used, waiting])).toEqual([['GLUE', '1', null], ['PAINT', null, '10']]);
    expect(inspected).toMatchObject([{ item: 'GLUE', batch: 'L1', quantity: '10', accepted: '10', rejected: '0' }]);
    expect(to_inspect).toEqual([{ document: inspection_number, item: 'PAINT', batch: 'A', quantity: '10' }]);

    const hold = await reject(inspection, 4);
    expect(of(await where('L1'), 'PAINT')).toEqual([[null, '6', null, '4']]);
    const found = { date: day(), document: inspection_number, item: 'PAINT', batch: 'A', quantity: '10', accepted: '6', rejected: '4' };
    expect((await what('A')).inspected).toMatchObject([{ item: 'GLUE', batch: 'L1', accepted: '10' }, found]);
    expect(await what('A')).not.toHaveProperty('to_inspect');

    // One is used, one is scrapped, one is inspected again, and one is still held.
    expect(await shop.held.decide(hold, 'use', 1, { note: 'Below the desk' })).toMatchObject(done);
    expect(await shop.held.decide(hold, 'scrap', 1)).toMatchObject(done);
    expect(await shop.held.decide(hold, 'again', 1)).toMatchObject(done);
    expect(of(await where('L1'), 'PAINT')).toEqual([[null, '7', '1', '1']]);
    const both = await what('A');
    expect([both.inspected, both.to_inspect]).toMatchObject([[{ item: 'GLUE' }, found], [{ item: 'PAINT', batch: 'A', quantity: '1' }]]);

    // The panels went into nothing that came into stock any more: neither the batch nor its inspections are on a list.
    await shop.good(shop.reverse(report.id));
    expect(of(await where('L1'), 'PAINT')).toEqual([]);
    expect(await what('A')).toEqual({ orders: [], received: { purchase: [] } });
  });

  it('a batch of which every piece was scrapped was not made', async () => {
    const { inspection } = await makes('PAINT', 'B');
    expect(await shop.held.decide(await reject(inspection, 10), 'scrap', 10)).toMatchObject(done);
    expect(of(await where('L1'), 'PAINT')).toEqual([]);
    expect((await what('B')).orders).toEqual([]);
  });

  it('says the same of a product without batches, by the numbers of the last operation', async () => {
    const { inspection } = await makes('DESK');
    expect(of(await where('L1'), 'DESK')).toEqual([[null, null, '10', null]]);
    await reject(inspection, 3);
    expect(of(await where('L1'), 'DESK')).toEqual([[null, '7', null, '3']]);
  });

  it('shows the inspections of every batch that is in it', async () => {
    await makes('PAINT', 'C');
    expect(await shop.press('erp_stock_balance', 'erp_inspect_goods', (await shop.rows('erp_stock_balance', { batch: shop.idOf('L1') }))[0].id, 'inspector', { quantity: 2, plan: shop.idOf('LOOK') })).toMatchObject(done);
    expect((await what('C')).to_inspect).toMatchObject([{ item: 'GLUE', batch: 'L1', quantity: '2' }, { item: 'PAINT', batch: 'C', quantity: '10' }]);
    expect(await where('L1')).not.toHaveProperty('to_inspect');
  });

  it('a conversion does not date a batch again of which pieces wait', async () => {
    await makes('PAINT', 'C');
    await shop.receive('MAIN', [{ item: 'SCREW', quantity: 5 }]);
    expect(await converting(shop).tried(['1 SCREW'], [['1 PAINT', { batch: 'C', expires_on: day(5) }]])).toMatchObject({ ok: false, code: 'EXPIRY_OF_BATCH_STAYS' });
  });

  it('Convert takes what may be used, without what waits', async () => {
    const [{ id }] = await shop.rows('erp_stock_balance', { batch: shop.idOf('L1') });
    const inspected = (quantity: number) => shop.press('erp_stock_balance', 'erp_inspect_goods', id, 'inspector', { quantity, plan: shop.idOf('LOOK') });
    const convert = () => shop.press('erp_stock_balance', 'erp_convert_stock', id, 'clerk');
    expect(await inspected(2)).toMatchObject(done);
    const draft = await convert();
    expect(draft).toMatchObject(done);
    expect((await shop.rows('erp_conversion_line', { conversion: draft.data.id })).map(({ quantity }) => Number(quantity))).toEqual([8]);
    expect(await inspected(8)).toMatchObject(done);
    expect(await convert()).toMatchObject({ ok: false, code: 'NOTHING_TO_CONVERT' });
  });
});
