import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { converting, type Goods } from '../conversions/conversion-room';
import { day } from '../fixtures/stock-company';
import { openOrderCosts } from './order-costs-room';

/** Rules 130 to 133 of docs/stages/04/design.md where goods are converted too: rules 364 and 365 of docs/stages/07/design.md. The answers are those of the examples. */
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
