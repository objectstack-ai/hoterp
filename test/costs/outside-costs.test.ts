import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { day, UNITS } from '../fixtures/stock-company';
import { holding } from '../quality/held-room';
import { openOutsideCosts, type OutsideCosts } from './outside-costs-room';

/** What outside work costs: rules 291 to 293 of docs/stages/05/design.md, with the examples of part 5C. */
describe('What outside work costs', () => {
  let room: OutsideCosts;
  beforeAll(async () => { room = await openOutsideCosts(); });
  afterAll(() => room?.close());
  beforeEach(() => room.begin());

  /** EX-05-51 up to the first run of the job: 20 FRAME made and finished, coated at 6.00. */
  const finished = async (price: number | null = 6) => {
    const work = await room.welded();
    const { id, lines: [line] } = await room.ordered(work, price);
    await room.receiveWork([{ for: line!, good: 20 }]);
    await room.packed(work, 20);
    await room.finish(work);
    await room.run();
    return { work, line: line!, order: id };
  };
  /** EX-05-53: *Coat* is done, and the job has seen the order and the purchase order before *Pack* reports 4. */
  const underWay = async (price: number | null = 6, more = {}) => {
    const work = await room.welded();
    const { id, lines: [line] } = await room.ordered(work, price, 20, more);
    await room.run();
    await room.receiveWork([{ for: line!, good: 20 }]);
    return { work, line: line!, order: id };
  };

  it('EX-05-51 it is expected at the price of the order, and then costs what is billed', async () => {
    const { work, line } = await finished();
    expect(await room.costs(work)).toMatchObject({ material: 140, outside: 120, total: 260, made_value: 260 });
    expect(await room.outside(work)).toEqual([120, 0]);
    expect(await room.figures()).toMatchObject({ not_billed: 120, not_received: 0, goods: [0, 0] });
    const bill = await room.billed(line, 6.3);
    await room.run();
    expect(await room.costs(work)).toMatchObject({ outside: 126, total: 266, made_value: 266 });
    expect(await room.outside(work)).toEqual([0, 126]);
    expect(await room.figures()).toMatchObject({ not_billed: 0, not_received: 0 });
    // EX-05-56.
    await room.credited(0, [{ credited_line: bill.lines[0], price: 10, price_only: true }], { supplier: room.idOf('Bright Coating') });
    await room.run();
    expect(await room.costs(work)).toMatchObject({ outside: 116, total: 256, made_value: 256 });
  });

  it('EX-05-53 what is made before the order is finished has its share of what is expected', async () => {
    const { work } = await underWay();
    await room.packed(work, 4);
    await room.run();
    expect([await room.worthOf(work, ['material']), await room.worthOf(work, ['outside'])]).toEqual([28, 24]);
  });

  it('EX-05-57 a tax that counts as cost is part of it', async () => {
    const { id: tax_rate } = await room.create('accountsManager', 'erp_tax_rate', { name: 'Not back', percentage: 10, counts_as_cost: true });
    const { work } = await underWay(6, { tax_rate });
    await room.packed(work, 4);
    await room.run();
    expect([await room.worthOf(work, ['material']), await room.worthOf(work, ['outside'])]).toEqual([28, 26.4]);
  });

  it('EX-05-58 the price can come later', async () => {
    await room.noPriceKnown();
    const work = await room.welded();
    await room.run();
    expect(await room.says(work)).toBe(true);
    const { lines: [line] } = await room.ordered(work);
    await room.run();
    expect(await room.says(work)).toBe(false);
    await room.receiveWork([{ for: line!, good: 20 }]);
    await room.packed(work, 4);
    await room.run();
    expect(await room.worthOf(work)).toBe(52);
  });

  it('EX-05-52 scrapped pieces cost something only when they are paid', async () => {
    for (const [scrapped_is_paid, amount] of [[false, 60], [true, 66]] as const) {
      const work = await room.welded();
      const { lines: [line] } = await room.ordered(work, 6, 20, { scrapped_is_paid });
      const receipt = await room.receiveWork([{ for: line!, good: 10, scrapped: 1 }]);
      expect(await room.outside(work)).toEqual([amount, 0]);
      await room.reverseReceipt(receipt.id);
      expect(await room.outside(work)).toEqual([0, 0]);
      await room.receive('MAIN', [{ item: 'TUBE', quantity: 60, unit_cost: 2 }]);
    }
  });

  it('EX-05-59 and EX-05-135 the purchase order that was confirmed last says what is expected, and one that was cancelled says nothing', async () => {
    const second = async (work: string) => room.ordered(work, 600);
    const { work } = await underWay();
    const wrong = await second(work);
    await room.good(room.cancelOrder(wrong.id));
    await room.run();
    await room.packed(work, 4);
    await room.run();
    expect(await room.worthOf(work)).toBe(52);
  });
  it('EX-05-59 it stands while the job runs', async () => {
    const { work } = await underWay();
    const wrong = await room.ordered(work, 600);
    await room.run();
    await room.packed(work, 4);
    await room.run();
    expect(await room.worthOf(work)).toBe(2428);
    await room.good(room.cancelOrder(wrong.id));
    await room.run();
    expect(await room.worthOf(work)).toBe(2428);
    await room.packed(work, 16);
    await room.finish(work);
    await room.run();
    expect(await room.worthOf(work)).toBe(260);
  });
  it('EX-05-135 the run that values a report works out first what is expected', async () => {
    const { work } = await underWay();
    const wrong = await room.ordered(work, 600);
    await room.run();
    await room.packed(work, 4);
    await room.good(room.cancelOrder(wrong.id));
    await room.run();
    expect(await room.worthOf(work)).toBe(52);
  });
  it('the last Confirm counts also when it changed nothing, and a deleted line no more', async () => {
    const work = await room.welded();
    const first = await room.ordered(work, 6);
    const second = await room.ordered(work, 7);
    await room.run();
    expect(await room.costs(work)).toMatchObject({ expected_outside: 140 });
    await room.good(room.reopenOrder(first.id));
    await room.good(room.confirmOrder(first.id));
    await room.run();
    expect(await room.costs(work)).toMatchObject({ expected_outside: 120 });
    await room.good(room.reopenOrder(first.id));
    await room.addLine(first.id, { for: [work], quantity: 1, price: 6 });
    await room.good(room.deleteLine(first.lines[0]!));
    await room.run();
    expect(await room.costs(work)).toMatchObject({ expected_outside: 140 });
    expect(second.lines).toHaveLength(1);
  });

  it('a purchase order from before costs were kept whose cost cannot be written keeps only its own work order from the job', async () => {
    const [first, other] = [await room.welded(), await room.welded()];
    const orders = [await room.ordered(first, 6), await room.ordered(other, 7)];
    for (const { lines: [line] } of orders) await room.receiveWork([{ for: line!, good: 20 }]);
    for (const object of ['erp_purchase_order_cost', 'erp_outside_cost', 'erp_work_order_cost']) await room.remove(object); // as if this was all before costs were kept
    const engine = room.stack.kernel.getService<any>('objectql');
    const insert = engine.insert;
    const broken = vi.spyOn(engine, 'insert').mockImplementation(async (...given: any[]) => {
      if (given[0] === 'erp_purchase_order_cost' && [given[1]].flat().some(({ purchase_order_line }) => purchase_order_line === orders[0]!.lines[0])) throw new Error('the disk is full');
      return insert.apply(engine, given);
    });
    try {
      expect(await room.failing()).toContain('the disk is full');
    } finally {
      broken.mockRestore();
    }
    expect((await room.costs(other)).outside).toBe(140);
    await room.run();
    expect([(await room.costs(first)).outside, (await room.costs(other)).outside]).toEqual([120, 140]);
  });
  it('EX-05-134 a purchase order without a price', async () => {
    await room.noPriceKnown();
    const { work, order, line } = await underWay(null);
    await room.packed(work, 4);
    await room.run();
    expect(await room.worthOf(work)).toBe(28);
    expect(await room.says(work)).toBe(true);
    await room.good(room.reopenOrder(order));
    await room.good(room.editLine(line, { price: 6 }));
    await room.good(room.confirmOrder(order));
    await room.packed(work, 16);
    await room.finish(work);
    await room.run();
    expect(await room.costs(work)).toMatchObject({ material: 140, outside: 120, total: 260, made_value: 260 });
    expect(await room.says(work)).toBe(false);
    expect(await room.figures()).toMatchObject({ not_billed: 120 });
  });

  it('nobody gave a price, the order is finished, and then the bill comes: it says so only until then (rule 291)', async () => {
    await room.noPriceKnown();
    const { work, line } = await finished(null);
    expect(await room.costs(work)).toMatchObject({ material: 140, outside: 0, total: 140 });
    expect(await room.says(work)).toBe(true);
    await room.billed(line, 6);
    for (let i = 0; i < 2; i++) {
      await room.run();
      expect(await room.costs(work)).toMatchObject({ material: 140, outside: 120, total: 260, made_value: 260 });
      expect(await room.says(work)).toBe(false);
    }
  });

  it('another price that is confirmed after pieces came changes their cost from the day of that Confirm on (rules 74 and 291)', async () => {
    const work = await room.welded();
    const { id, lines: [line] } = await room.ordered(work, 6);
    await room.receiveWork([{ for: line!, good: 20 }], { date: day(-2) });
    await room.good(room.reopenOrder(id));
    await room.good(room.editLine(line!, { price: 7 }));
    await room.good(room.confirmOrder(id));
    expect(await room.outsideByDay(work)).toEqual({ [day(-2)]: 120, [day(0)]: 20 });
  });
  it('what a supplier asks in another currency is expected at the rate of today (rule 292)', async () => {
    await room.create('accountsManager', 'sys_exchange_rate', { currency: 'GBP', rate: 0.8, effective_date: day(-10) });
    const [asked] = (await room.rows('erp_supplier_item')).filter(({ item }) => item === room.idOf('COATING'));
    await room.write('erp_supplier_item', { id: asked!.id, price: 5, currency: 'GBP' });
    const work = await room.welded();
    await room.run();
    expect(await room.costs(work)).toMatchObject({ expected_outside: 125 });
    expect(await room.says(work)).toBe(false);
  });
  it('what a supplier asks for another unit says nothing about the unit in which the work is ordered (rule 292)', async () => {
    const [asked] = (await room.rows('erp_supplier_item')).filter(({ item }) => item === room.idOf('COATING'));
    await room.write('erp_supplier_item', { id: asked!.id, unit: UNITS.box });
    const work = await room.welded();
    await room.run();
    expect(await room.costs(work)).toMatchObject({ expected_outside: 0 });
    expect(await room.says(work)).toBe(true);
  });
  it('pieces that a decision scrapped cost nothing, and cost it again when the decision is taken back (rule 213)', async () => {
    const held = holding(room as never);
    const [{ id: responsible }] = await room.rows('sys_user', { email: 'qualitymanager@example.com' }) as [{ id: string }];
    await room.begin({ plan: (await room.create('qualityManager', 'erp_inspection_plan', { name: 'Coating', responsible })).id });
    const { work } = await underWay();
    const hold = await room.rejected(work, 4);
    expect(await room.outside(work)).toEqual([120, 0]);
    await room.good(held.decide(hold, 'scrap', 4));
    expect(await room.outside(work)).toEqual([96, 0]);
    await room.good(held.takeBack((await held.decisionsOn(hold))[0]!.id));
    expect(await room.outside(work)).toEqual([120, 0]);
    await room.run();
    expect(await room.costs(work)).toMatchObject({ outside: 120 });
  });

  it('EX-05-133 what is settled outside costs its amount, and the accounts wait until the job has seen it', async () => {
    // Everything on the last day of the month before, which is closed.
    const { work, line } = await finished();
    await room.settled(line, 6);
    expect(await room.figures()).toMatchObject({ not_billed: 0, settled_outside: 120 });
    await room.run();
    expect(await room.costs(work)).toMatchObject({ outside: 120, total: 260, made_value: 260 });
  });

  it('EX-05-60 what is billed before it is there', async () => {
    const work = await room.welded();
    const { lines: [line] } = await room.ordered(work);
    await room.billed(line!, 6);
    expect(await room.figures()).toMatchObject({ not_billed: 0, not_received: 120, goods: [0, 0] });
    await room.receiveWork([{ for: line!, good: 20 }]);
    expect(await room.figures()).toMatchObject({ not_billed: 0, not_received: 0 });
    expect(await room.outside(work)).toEqual([0, 120]);
  });
});
