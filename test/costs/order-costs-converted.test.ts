import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { converting, type Goods } from '../conversions/conversion-room';
import { day } from '../fixtures/stock-company';
import { later } from './order-costs-acts';
import { openOrderCosts } from './order-costs-room';

/** Rules 130 to 133 of docs/stages/04/design.md where goods are converted too: rules 364 and 365 of docs/stages/07/design.md. The answers are those of the examples, or worked out beside the test. */
describe('What an order costs when goods are converted', () => {
  let room: Awaited<ReturnType<typeof openOrderCosts>> & Pick<ReturnType<typeof converting>, 'converted'>;
  const T = day(0);
  beforeAll(async () => {
    const costs = await openOrderCosts();
    await costs.currency('USD');
    room = { ...costs, converted: converting(costs).converted };
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  afterEach(async () => {
    await room.addsUp();
    const before = await room.everything();
    await room.earlier(10);
    await room.run();
    expect(await room.everything()).toEqual(before); // another run changes nothing
    await room.forget();
    await room.run();
    expect(await room.everything()).toEqual(before); // and neither does one that works everything out at once
    vi.useRealTimers();
  });
  /** An order for so many, of one of each of these by hand. */
  const makes = async (product: string, quantity: number, ...items: string[]) => {
    const { id } = await room.released(product, quantity, { lines: items.map((item) => ({ item, base_quantity: 1, how_taken: 'by_hand' })), steps: [{ operation_number: 10, name: 'Make', reported: true }] });
    await room.press('erp_work_order', 'erp_free_materials', id, 'production');
    return id as string;
  };
  const post = async (work_order: string, good_quantity: number) => {
    const { id } = await room.create('shopFloor', 'erp_production_report', { work_order, operation: (await room.operation(work_order, 10)).id, good_quantity, report_date: T });
    await room.good(room.press('erp_production_report', 'erp_post_production_report', id, 'shopFloor'));
    return id as string;
  };
  /** `'10 LEG > 10 PEG'`. PEG of the examples is TOP here. */
  const convert = (text: string) => {
    const [out, into] = text.split(' > ').map((side) => [side] as Goods[]);
    return room.converted(out, into);
  };
  const expected = async (work_order: string) => Number((await room.rows('erp_work_order_cost', { work_order }))[0].expected_material);
  const cameInAt = async (conversion: { id: string }) => {
    const [{ id }] = (await room.rows('erp_stock_ledger', { source_record: conversion.id })).filter(({ quantity }) => Number(quantity) > 0);
    return Math.round((await room.rows('erp_value_ledger', { stock_ledger: id })).reduce((sum, { amount }) => sum + Number(amount), 0) * 100) / 100;
  };

  it('EX-04-164: two orders met by one run, and a conversion between them', async () => {
    await room.receive(day(-1), 'BOARD', 20, 8);
    const b = (await room.released('DESK', 2, { lines: [{ item: 'TOP', base_quantity: 5, how_taken: 'by_hand' }], steps: [{ operation_number: 10, name: 'Make', reported: true }] })).id;
    const a = await makes('LEG', 10, 'BOARD');
    await room.issued(a, [{ item: 'BOARD', quantity: 10 }]);
    await post(a, 10);
    const conversion = await convert('10 LEG > 10 TOP');
    await room.run();
    expect([await expected(a), await cameInAt(conversion), await expected(b)]).toEqual([80, 80, 80]);
  });

  it('EX-04-168: what is made of a report that has no value yet', async () => {
    await room.receive(day(-1), 'TOP', 10, 8);
    const a = await makes('LEG', 10, 'TOP');
    await room.issued(a, [{ item: 'TOP', quantity: 10 }]);
    await post(a, 10);
    const conversion = await convert('10 LEG > 10 TOP');
    await room.run();
    expect([await expected(a), await cameInAt(conversion)]).toEqual([80, 80]);
  });
  it('EX-04-168, the second case: some were there', async () => {
    await room.receive(day(-1), 'TOP', 10, 8);
    await room.receive(day(-1), 'LEG', 4, 5);
    const a = await makes('LEG', 6, 'TOP');
    await room.issued(a, [{ item: 'TOP', quantity: 6 }]);
    await post(a, 6);
    await convert('10 LEG > 10 TOP');
    await room.run();
    expect(await expected(a)).toBe(48);
  });

  it('EX-04-169: converted twice before the first run', async () => {
    await room.receive(day(-1), 'TOP', 14, 8);
    await room.receive(day(-1), 'BOARD', 10, 5);
    const a = await makes('LEG', 10, 'TOP', 'BOARD');
    await room.issued(a, [{ item: 'TOP', quantity: 10 }]);
    await post(a, 10);
    await convert('10 LEG > 10 TOP');
    await convert('10 TOP > 10 BOARD');
    await room.run();
    expect(await expected(a)).toBe(130);
  });
  it.each([['second', 25, 50], ['third', 20, 53.34]])('EX-04-169, the %s case: converted back into %i', async (_, legs, answer) => {
    await room.receive(day(-1), 'TOP', 10, 8);
    const a = await makes('LEG', 10, 'TOP');
    await room.issued(a, [{ item: 'TOP', quantity: 10 }]);
    await post(a, 10);
    await convert('10 LEG > 10 TOP');
    await convert(`10 TOP > ${legs} LEG`);
    await room.run();
    expect(await expected(a)).toBe(answer);
  });

  it('EX-04-173, the second case: reported, reversed and reported again, and the rest converted', async () => {
    await room.receive(day(-1), 'TOP', 10, 8);
    await room.receive(day(-1), 'LEG', 4, 5);
    const a = await makes('LEG', 10, 'TOP');
    const report = await post(a, 10);
    await room.good(room.press('erp_production_report', 'erp_reverse_production_report', report, 'production', { report_date: T }));
    await post(a, 10);
    await convert('4 LEG > 4 TOP');
    await room.run();
    expect(await expected(a)).toBe(71.43);
  });

  it('EX-04-174: a material in a ring on the day of the Release', async () => {
    await room.receive(day(-1), 'DESK', 3, 33.33333);
    await convert('2 DESK > 2 LEG');
    await convert('1 LEG > 1 DESK');
    const a = await makes('TOP', 300, 'DESK');
    await room.run();
    expect(await expected(a)).toBe(9999);
  });

  // 4.94 for 4. On T, 2 DESK are 2.47, and the LEG that comes back is 1.235 of it, so 3 DESK are worth 3.705, kept as 3.71: 300 cost 371.00. What another order used and gave back changes nothing of that (rule 133).
  it.each([false, true])('a material in a ring, and another order used some of it and gave it back on that day: %s', async (given_back) => {
    await room.receive(day(-1), 'DESK', 4, 1.235);
    if (given_back) {
      const other = await makes('BOARD', 1, 'DESK');
      await room.issued(other, [{ item: 'DESK', quantity: 1 }]);
      await room.returned(other, [{ item: 'DESK', quantity: 1 }]);
    }
    await convert('2 DESK > 2 LEG');
    await convert('1 LEG > 1 DESK');
    const a = await makes('TOP', 300, 'DESK');
    await room.run();
    expect(await expected(a)).toBe(371);
  });

  // 10 TOP at 4.00 were there. 10 more come from the LEG, worth 80.00: 20 TOP are 120.00, so 10 of them 60.00. B was released first, and still comes after A.
  it('an order comes after the one whose product was converted into its material, which had a cost before', async () => {
    await room.receive(day(-1), 'BOARD', 10, 8);
    await room.receive(day(-1), 'TOP', 10, 4);
    await room.run();
    const b = await makes('DESK', 10, 'TOP');
    const a = await makes('LEG', 10, 'BOARD');
    await room.issued(a, [{ item: 'BOARD', quantity: 10 }]);
    await post(a, 10);
    await convert('10 LEG > 10 TOP');
    await room.run();
    expect([await expected(a), await expected(b)]).toEqual([80, 60]);
  });

  // A is settled, and its 10 LEG at 80.00 became TOP. Then 10 BOARD at 20.00 are entered for the day before: a BOARD was worth 14.00, so A cost 140.00. With the 40.00 of the others 20 TOP are 180.00, and 10 of them 90.00.
  it('an order comes after one that was settled before, and costs something else since', async () => {
    await room.receive(day(-1), 'BOARD', 10, 8);
    await room.receive(day(-1), 'TOP', 10, 4);
    const a = await makes('LEG', 10, 'BOARD');
    await room.issued(a, [{ item: 'BOARD', quantity: 10 }]);
    await post(a, 10);
    await convert('10 LEG > 10 TOP');
    await room.finished(a);
    for (let i = 0; i < 2; i++) {
      later(); // so that only the new worth of its BOARD leads the job to A
      await room.run();
    }
    await room.receive(day(-1), 'BOARD', 10, 20);
    const b = await makes('DESK', 10, 'TOP');
    await room.run();
    expect(await room.costOf(a)).toMatchObject({ material: 140, made_value: 140 });
    expect(await expected(b)).toBe(90);
  });

  // The DESK was made at the 10.00 of one LEG. It became the TOP that the order used two days later, which carries those 10.00 back into it: with 3 LEG it cost 40.00, and 30.00 of that are lost.
  it('a conversion carries what an order made back into it: it is not settled (rule 131)', async () => {
    await room.receive(day(-6), 'LEG', 10, 10);
    await room.run();
    const a = await makes('DESK', 1, 'LEG');
    await room.run();
    const made = await room.did(a, 10, 1, null, { report_date: day(-5) });
    await room.issued(a, [{ item: 'LEG', quantity: 3 }], { date: day(-4) });
    await room.converted(['1 DESK'], ['1 TOP'], { conversion_date: day(-4) });
    await room.issued(a, [{ item: 'TOP', quantity: 1 }], { date: day(-3) });
    await room.finished(a);
    expect(await room.valued(made)).toEqual({ material: [10, 0], work: [0, 0] });
    expect(await room.lostOn(a)).toEqual([[T, 'used_again', 30]]);
  });

  // A makes LEG of TOP, LEG becomes BOARD, and B makes TOP of BOARD. A was released first, so it has the first turn: its TOP cost 8.00. Its 10 LEG are 80.00 as BOARD, beside 10 BOARD at 20.00: 280.00 for 20, and B uses 10 of them.
  it('orders take turns in a circle that goes through a conversion', async () => {
    await room.receive(day(-1), 'TOP', 10, 8);
    await room.receive(day(-1), 'BOARD', 10, 20);
    const a = await makes('LEG', 10, 'TOP');
    const b = await makes('TOP', 10, 'BOARD');
    await room.issued(a, [{ item: 'TOP', quantity: 10 }]);
    await post(a, 10);
    await convert('10 LEG > 10 BOARD');
    await room.issued(b, [{ item: 'BOARD', quantity: 10 }]);
    await post(b, 10);
    await room.run();
    expect([await expected(a), await expected(b)]).toEqual([80, 140]);
  });

  it('EX-07-132: a work order in the ring', async () => {
    await room.receive(day(-1), 'LEG', 10, 5);
    await room.receive(day(-1), 'DESK', 1, 1000);
    const conversion = await convert('1 DESK > 100 LEG');
    const { id } = await room.released('DESK', 1, { lines: [{ item: 'LEG', base_quantity: 110, how_taken: 'by_hand' }], steps: [{ operation_number: 10, name: 'Make', reported: true }] });
    await room.issued(id, [{ item: 'LEG', quantity: 110 }]);
    await post(id, 1);
    await room.good(room.press('erp_work_order', 'erp_finish_work_order', id, 'production'));
    await room.run();
    const costs = await room.itemCosts();
    expect(await cameInAt(conversion)).toBe(525);
    expect(['DESK', 'LEG'].map((code) => [Number(costs.get(code)!.quantity), Number(costs.get(code)!.value)])).toEqual([[1, 525], [0, 0]]);
    expect(await room.takenOff('LEG')).toEqual([[T, 525]]);
  });
});
