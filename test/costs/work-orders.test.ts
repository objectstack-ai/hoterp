import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { day } from '../fixtures/stock-company';
import { issueRoom } from '../making/issues/issues';
import { workshop } from '../making/workshop';
import { IN_PARTS, openCosting } from './costing-room';

/** Rule 129 of docs/stages/04/design.md in the app: what comes back from a work order comes in at what it had left at. How that is shared is in average-days.test.ts, with more cases. */
describe('What material costs that comes back from a work order', () => {
  const open = async () => {
    const room = await openCosting();
    const shop = { ...room, ...workshop(room) };
    return { ...shop, ...issueRoom(shop), stock: room };
  };
  let room: Awaited<ReturnType<typeof open>>;
  const T = day(0);
  beforeAll(async () => {
    room = await open();
    await room.currency('USD');
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  afterEach(async () => {
    await room.addsUp();
    await room.workAddsUp();
    // Everything is still the same when all of it is worked out at once, or in parts of a few rows, however often the job ran before.
    const rows = await averages();
    for (const job of [undefined, IN_PARTS] as const) {
      await room.remove('erp_value_ledger', { kind: 'average' });
      await room.remove('erp_item_cost');
      expect(await room.run(job)).toBeUndefined();
      expect(await averages()).toEqual(rows);
    }
  });
  const run = async () => expect(await room.run()).toBeUndefined();
  /** The next run finds only what is posted from now on. */
  const ran = async () => {
    await room.earlier(10);
    await run();
    await room.earlier(10);
  };
  const averages = async () => {
    const sums = new Map<string, number>();
    for (const row of await room.rows('erp_value_ledger', { kind: 'average' })) {
      const key = `${row.stock_ledger} ${String(new Date(row.value_date).toISOString()).slice(0, 10)}`;
      sums.set(key, Math.round(((sums.get(key) ?? 0) + Number(row.amount)) * 100) / 100);
    }
    return Object.fromEntries([...sums].filter(([, amount]) => amount).sort());
  };
  const good = async (answer: ReturnType<typeof room.press>) => {
    const { ok, code, message, data } = await answer;
    expect(ok, `${code} ${message}`).toBe(true);
    return data?.result ?? data;
  };
  const released = async (values: { bill?: string } = {}) => {
    const { id } = await room.draftWorkOrder({ product: 'DESK', quantity: 10, ...values });
    await good(room.press('erp_work_order', 'erp_release_work_order', id, 'production'));
    return id;
  };
  const receive = (date: string, item: string, quantity: number, unit_cost: number, batch?: string) => room.receive('MAIN', [{ item, quantity, unit_cost, ...(batch && { batch }) }], { date });
  const value = async (item: string) => {
    const cost = (await room.itemCosts()).get(item)!;
    return [Number(cost.quantity), Number(cost.value), cost.cost_missing];
  };

  it.each([['in one return', [7], [18]], ['in two', [5, 2], [14, 4]]])('EX-04-131: legs of today and of yesterday, %s', async (_how, quantities, worth) => {
    const order = await released();
    await receive(day(-1), 'LEG', 20, 2);
    await room.issued(order, [{ item: 'LEG', quantity: 6 }], { date: day(-1) });
    await ran();
    await receive(T, 'LEG', 17, 4);
    const today = await room.issued(order, [{ item: 'LEG', quantity: 4 }]);
    const returns = [];
    for (const quantity of quantities) returns.push(await room.returned(order, [{ item: 'LEG', quantity }]));
    await run();
    expect([await room.worth(today, T), ...(await Promise.all(returns.map((id) => room.worth(id, T))))]).toEqual([-12, ...worth]);
    expect(await value('LEG')).toEqual([34, 102, false]);
  });

  it('EX-04-108: the glue came back, and each batch at what that batch had left at', async () => {
    const order = await released();
    for (const batch of ['L1', 'L2']) await room.batch('GLUE', batch, day(30));
    await receive(day(-3), 'GLUE', 10, 4, 'L1');
    await room.issued(order, [{ item: 'GLUE', quantity: 2.5, batch: 'L1' }], { date: day(-3) }); // 10.00
    await receive(day(-2), 'GLUE', 7.5, 6, 'L2'); // 75.00 for 15
    await room.issued(order, [{ item: 'GLUE', quantity: 2, batch: 'L2' }], { date: day(-2) }); // 10.00
    await ran();
    const back = await room.returned(order, [{ item: 'GLUE', quantity: 2.5, batch: 'L1' }, { item: 'GLUE', quantity: 1, batch: 'L2' }], { date: day(-1) });
    await run();
    expect([await room.worth(back, T, 1), await room.worth(back, T, 2)]).toEqual([10, 5]);
    expect(await value('GLUE')).toEqual([16.5, 80, false]);
  });

  it('what a report took counts too, until the report is reversed', async () => {
    const bill = await room.draftBill({ item: 'DESK', makes: 1, lines: [{ item: 'LEG', quantity: 4, how_taken: 'when_reported' }], operations: [{ operation_number: 10, name: 'Assemble', reported: true }] });
    await good(room.press('erp_bill_of_materials', 'erp_activate_bill', bill.id, 'production'));
    const order = await released({ bill: bill.id });
    await receive(day(-6), 'LEG', 20, 2);
    const [operation] = await room.rows('erp_work_order_operation', { work_order: order });
    const report = await room.create('shopFloor', 'erp_production_report', { work_order: order, operation: operation.id, good_quantity: 2, report_date: day(-5) });
    await good(room.press('erp_production_report', 'erp_post_production_report', report.id, 'shopFloor')); // 8 legs, 16.00
    await receive(day(-4), 'LEG', 12, 4); // 72.00 for 24
    await room.issued(order, [{ item: 'LEG', quantity: 2 }], { date: day(-4) }); // 6.00
    const back = await room.returned(order, [{ item: 'LEG', quantity: 2 }], { date: day(-3) }); // 22.00 × 2 ÷ 10
    await ran();
    expect(await room.worth(back, T)).toBe(4.4);
    await good(room.press('erp_production_report', 'erp_reverse_production_report', report.id, 'production', { report_date: day(-1) }));
    await run();
    expect([await room.worth(back, day(-2)), await room.worth(back, T)]).toEqual([4.4, 6]); // all that the order used is the issue of 6.00
    expect(await value('LEG')).toEqual([32, 88, false]); // all that was bought
  });

  /** An order for which reports take the legs. */
  const takenByReports = async () => {
    const bill = await room.draftBill({ item: 'DESK', makes: 1, lines: [{ item: 'LEG', quantity: 5, how_taken: 'when_reported' }], operations: [{ operation_number: 10, name: 'Assemble', reported: true }] });
    await good(room.press('erp_bill_of_materials', 'erp_activate_bill', bill.id, 'production'));
    const order = await released({ bill: bill.id });
    const [operation] = await room.rows('erp_work_order_operation', { work_order: order });
    return { order, take: async (legs: number, date: string) => {
      const report = await room.create('shopFloor', 'erp_production_report', { work_order: order, operation: operation.id, good_quantity: legs / 5, report_date: date });
      await good(room.press('erp_production_report', 'erp_post_production_report', report.id, 'shopFloor'));
      return report.id as string;
    } };
  };

  it.each([
    ['the issue of T−4', 'issue', 0, 20, 40],
    ['the issue of T−3', 'issue', 1, 40, 20],
    ['the report of T−4', 'report', 0, 20, 40],
  ] as const)('EX-04-145: brought back, and then %s was reversed', async (_what, how, which, undone, then) => {
    const { order, take } = how === 'report' ? await takenByReports() : { order: await released(), take: undefined };
    const left = [];
    for (const [ago, price] of [[-4, 2], [-3, 4]]) {
      await receive(day(ago), 'LEG', 10, price);
      left.push(take ? await take(10, day(ago)) : await room.issued(order, [{ item: 'LEG', quantity: 10 }], { date: day(ago) }));
    }
    const back = await room.returned(order, [{ item: 'LEG', quantity: 10 }], { date: day(-2) });
    await ran();
    expect([await room.worth(back, T), await value('LEG')]).toEqual([30, [10, 30, false]]);
    const reversal = take
      ? await good(room.press('erp_production_report', 'erp_reverse_production_report', left[which], 'production', { report_date: T }))
      : await room.reverse(left[which], 'manager', { issue_date: T });
    expect(reversal.code, reversal.message).toBeUndefined();
    await run();
    expect([await room.worth(back, day(-1)), await room.worth(back, T)]).toEqual([30, then]);
    const [{ id }] = await room.rows('erp_stock_ledger', { item: room.idOf('LEG'), ledger_date: T });
    expect((await room.rows('erp_value_ledger', { stock_ledger: id })).reduce((sum, { amount }) => sum + Number(amount), 0)).toBe(undone);
    expect(await value('LEG')).toEqual([20, 60, false]);
  });

  it('EX-04-146: brought back before it was issued, posted before that was refused', async () => {
    const order = await released();
    await receive(day(-4), 'LEG', 10, 2);
    await room.issued(order, [{ item: 'LEG', quantity: 4 }], { date: day(-3) });
    await receive(day(-2), 'LEG', 6, 4);
    const issue = await room.issued(order, [{ item: 'LEG', quantity: 9 }], { date: day(-1) });
    await ran();
    // Today it is refused with that day (test/making/issues/return.test.ts). It was not, so it is posted a day later here and dated back.
    const early = await room.returned(order, [{ item: 'LEG', quantity: 6 }], { date: day(-1) });
    await room.write('erp_material_issue', { id: early, issue_date: day(-2) });
    for (const { id } of await room.rows('erp_stock_ledger', { source_record: early })) await room.write('erp_stock_ledger', { id, ledger_date: day(-2) });
    await ran();
    expect([await room.worth(early, T), await room.worth(issue, T), await value('LEG')]).toEqual([13.5, -24.75, [9, 24.75, false]]);
    const rest = await room.returned(order, [{ item: 'LEG', quantity: 7 }], { date: T });
    await run();
    expect([await room.worth(rest, T), await value('LEG')]).toEqual([19.25, [16, 44, false]]);
  });

  it('EX-04-147: the return was a mistake too', async () => {
    const order = await released();
    await receive(day(-4), 'LEG', 10, 2);
    const issue = await room.issued(order, [{ item: 'LEG', quantity: 10 }], { date: day(-4) });
    const back = await room.returned(order, [{ item: 'LEG', quantity: 10 }], { date: day(-3) });
    await receive(day(-2), 'LEG', 10, 4);
    await ran();
    expect(await room.worth(back, T)).toBe(20);
    const undone = [];
    for (const document of [back, issue]) {
      const reversal = await room.reverse(document, 'manager', { issue_date: T });
      expect(reversal.code, reversal.message).toBeUndefined();
      undone.push(reversal.id);
    }
    await run();
    expect([await room.worth(back, T), await room.worth(undone[0], T), await room.worth(undone[1], T)]).toEqual([20, -20, 20]);
    expect(await value('LEG')).toEqual([20, 60, false]);
  });

  it('EX-04-147: the same where more of it came in on the day of the return', async () => {
    const order = await released();
    await receive(day(-4), 'LEG', 10, 2);
    const issue = await room.issued(order, [{ item: 'LEG', quantity: 10 }], { date: day(-4) });
    await receive(day(-3), 'LEG', 10, 4);
    const back = await room.returned(order, [{ item: 'LEG', quantity: 10 }], { date: day(-3) });
    await ran();
    expect(await room.worth(back, T)).toBe(20);
    const undone = [];
    for (const document of [back, issue]) {
      const reversal = await room.reverse(document, 'manager', { issue_date: T });
      expect(reversal.code, reversal.message).toBeUndefined();
      undone.push(reversal.id);
    }
    await run();
    expect([await room.worth(back, day(-1)), await room.worth(back, T), await room.worth(undone[0], T), await room.worth(undone[1], T)]).toEqual([20, 40, -40, 20]);
    expect(await value('LEG')).toEqual([20, 60, false]);
  });

  /** On a day that ends at nothing: 3 LEG for 10.00, of which an order gets 1 that comes back on that day, and then all 3. */
  it.each([
    ['its issue is reversed', 'reverse', 'afterwards'], ['its issue is reversed', 'reverse', 'at once'],
    ['it is returned', 'return', 'afterwards'], ['it is returned', 'return', 'at once'],
  ] as const)('the last known cost is the average of the day without what an order used and gave back on it: %s (%s), the next receipt valued %s', async (_how, way, when) => {
    const order = await released();
    const that_day = { date: day(-2) };
    await receive(day(-2), 'LEG', 2, 3.33);
    await receive(day(-2), 'LEG', 1, 3.34);
    const first = await room.issued(order, [{ item: 'LEG', quantity: 1 }], that_day);
    if (way === 'reverse') expect(await room.reverse(first, 'manager', { issue_date: day(-2) })).not.toHaveProperty('code');
    else await room.returned(order, [{ item: 'LEG', quantity: 1 }], that_day);
    await room.issued(order, [{ item: 'LEG', quantity: 3 }], that_day);
    const last_known = async () => {
      const { last_value, last_quantity } = (await room.itemCosts()).get('LEG')!;
      return [Number(last_value), Number(last_quantity)];
    };
    if (when === 'afterwards') {
      await ran();
      expect(await last_known()).toEqual([10, 3]);
    }
    const receipt = await room.receive('MAIN', [{ item: 'LEG', quantity: 100 }], { date: day(-1) });
    await run();
    // 100 × 10.00 ÷ 3, and not 100 × 13.33 ÷ 4.
    expect(await room.worth(receipt.id, T)).toBe(333.33);
    expect(await value('LEG')).toEqual([100, 333.33, true]);
  });

  it('what a report made of the same item had not left for the order, and did not come back from it', async () => {
    await receive(day(-6), 'LEG', 10, 2);
    await receive(day(-6), 'DESK', 10, 5);
    const { order, take } = await takenByReports();
    await room.issued(order, [{ item: 'DESK', quantity: 4 }], { date: day(-5) }); // 20.00, to be worked on again
    await take(10, day(-4)); // makes 2 DESK, for each of which 5 legs at 2.00 are expected (rule 130 of stage 4)
    await receive(day(-3), 'DESK', 10, 8);
    const back = await room.returned(order, [{ item: 'DESK', quantity: 4 }], { date: day(-3) });
    await run();
    expect(await room.worth(back, T)).toBe(20);
    expect(await value('DESK')).toEqual([22, 150, false]); // 30.00 + 20.00 + 80.00 + 20.00
  });

  it('an issue that was reversed before the days that are worked out counts for nothing in a later return', async () => {
    const order = await released();
    await receive(day(-9), 'LEG', 10, 2);
    const wrong = await room.issued(order, [{ item: 'LEG', quantity: 5 }], { date: day(-9) }); // 10.00
    await receive(day(-8), 'LEG', 10, 8); // 15 for 90.00
    await room.issued(order, [{ item: 'LEG', quantity: 5 }], { date: day(-8) }); // 30.00
    expect(await room.reverse(wrong, 'manager', { issue_date: day(-7) })).not.toHaveProperty('code');
    await ran();
    const back = await room.returned(order, [{ item: 'LEG', quantity: 4 }], { date: day(-2) });
    await run();
    expect(await room.worth(back, T)).toBe(24);
  });

  it('after an update: an item that cannot be valued stays as it was, and the next run puts it right', async () => {
    const order = await released();
    await receive(day(-9), 'LEG', 10, 2);
    await room.issued(order, [{ item: 'LEG', quantity: 5 }], { date: day(-9) });
    await receive(day(-7), 'LEG', 5, 6);
    const back = await room.returned(order, [{ item: 'LEG', quantity: 5 }], { date: day(-7) });
    await run();
    await room.earlier(60);
    await run();
    const [{ id, amount }] = await room.rows('erp_value_ledger', { source_record: back, kind: 'average' });
    await room.write('erp_value_ledger', { id, amount: Number(amount) + 10 });
    await room.write('erp_item_cost', { id: (await room.itemCosts()).get('LEG')!.id, orders_counted: null });
    await room.earlier(60);
    const engine = room.stack.kernel.getService<any>('objectql');
    const update = engine.update;
    // The last write of the item.
    const broken = vi.spyOn(engine, 'update').mockImplementation(function (this: unknown, ...given: any[]) {
      if (given[0] === 'erp_item_cost' && given[1]?.valued_through) throw new Error('the disk is full');
      return update.apply(engine, given);
    });
    try {
      expect(await room.run()).toContain('the disk is full');
    } finally {
      broken.mockRestore();
    }
    expect([await room.worth(back, T), Boolean((await room.itemCosts()).get('LEG')!.orders_counted)]).toEqual([20, false]);
    await run();
    expect([await room.worth(back, T), (await room.itemCosts()).get('LEG')!.orders_counted]).toEqual([10, true]);
  });

  // The two reasons for working an item out once more, and what is new: it begins on the first of the three days.
  it.each([
    ['with something newer', true, [-7, -5]],
    ['with goods without a cost from before', false, [-8, -7]],
    ['with goods without a cost from after', false, [-6, -7]],
  ] as const)('after an update: put right from the first day that was wrong, %s', async (_what, newer, [without, returned]) => {
    const order = await released();
    await receive(day(-9), 'LEG', 10, 2);
    await room.issued(order, [{ item: 'LEG', quantity: 5 }], { date: day(-9) });
    await receive(day(-8), 'LEG', 5, 6);
    await room.receive('MAIN', [{ item: 'LEG', quantity: 1 }], { date: day(without) });
    const back = await room.returned(order, [{ item: 'LEG', quantity: 5 }], { date: day(returned) });
    await run();
    const listed = async () => (await room.rows('erp_goods_without_cost')).map(({ item, ledger_date }) => [room.codeOf(item), String(new Date(ledger_date).toISOString()).slice(0, 10)]);
    expect([await room.worth(back, T), await listed()]).toEqual([10, [['LEG', day(without)]]]);
    const right = await averages();
    // Valued again well after all of it was posted, so that nothing of it is new.
    await room.earlier(60);
    await run();
    // As an earlier version left it: the return at another value, and in two cases no list of what has no cost.
    const [{ id, amount }] = await room.rows('erp_value_ledger', { source_record: back, kind: 'average' });
    await room.write('erp_value_ledger', { id, amount: Number(amount) + 10 });
    await room.write('erp_item_cost', { id: (await room.itemCosts()).get('LEG')!.id, orders_counted: null });
    if (!newer) await room.remove('erp_goods_without_cost');
    await room.earlier(60);
    if (newer) await room.stock.issue('MAIN', [{ item: 'LEG', quantity: 1 }], { date: day(-1) });
    await run();
    expect(await averages()).toMatchObject(right);
    expect([await room.worth(back, T), await listed()]).toEqual([10, [['LEG', day(without)]]]);
  });

  it('after an update: what an earlier version valued at the average of the day is put right by the next run, once', async () => {
    const order = await released();
    await receive(day(-9), 'LEG', 10, 2);
    await receive(day(-9), 'SCREW', 10, 1);
    await room.issued(order, [{ item: 'LEG', quantity: 5 }], { date: day(-9) });
    await receive(day(-7), 'LEG', 5, 6); // 40.00 for 10
    const back = await room.returned(order, [{ item: 'LEG', quantity: 5 }], { date: day(-7) });
    const sold = await room.stock.issue('MAIN', [{ item: 'LEG', quantity: 3 }], { date: day(-4) });
    await run();
    const right = await averages();
    expect([await room.worth(back, T), await room.worth(sold.id, T), await value('LEG')]).toEqual([10, -10, [12, 40, false]]);

    // Valued again well after all of it was posted, so that nothing of it is new.
    await room.earlier(60);
    await run();
    // As it was: the return at 4.00 a piece, and what was issued since too.
    for (const [document, more] of [[back, 10], [sold.id, -2]] as const) {
      const [{ id, amount }] = await room.rows('erp_value_ledger', { source_record: document, kind: 'average' });
      await room.write('erp_value_ledger', { id, amount: Number(amount) + more });
    }
    for (const [, { id, item }] of await room.itemCosts()) await room.write('erp_item_cost', { id, orders_counted: null, ...(room.codeOf(item) === 'LEG' && { value: 48 }) });
    await room.earlier(60);
    const through = async () => new Map([...(await room.itemCosts())].map(([code, { valued_through }]) => [code, Number(new Date(valued_through))]));
    const before = await through();
    await run();
    expect([await averages(), await value('LEG')]).toEqual([right, [12, 40, false]]);
    const after = await through();
    expect([after.get('LEG')! > before.get('LEG')!, after.get('SCREW')]).toEqual([true, before.get('SCREW')]);
    expect([...(await room.itemCosts()).values()].map(({ orders_counted }) => Boolean(orders_counted))).toEqual([true, true]);
    await room.earlier(60);
    const quiet = await through();
    await run();
    expect(await through()).toEqual(quiet);
  });
});
