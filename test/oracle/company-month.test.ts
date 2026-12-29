import { beforeAll, describe, expect, it } from 'vitest';
import { bought, countOf, deliver, model, move, moveTo, OK, onHand, receive, sendBack, sold, takeBack } from './bench';
import { addCost, begin } from './cost-bench';
import { bringBack, did, issueFor, recipe, toMake } from './making-bench';
import { asSaved, billed, edit, paid, pressBill, pressCredit, taxRate } from './money-bench';

// The month of docs/company-test/story.md on the model with part 4C and without 5C: the steps that move goods or money. Its inspections are left out:
// what they let through or refuse moves the same goods here. The numbers are those of the set *with 4C alone*, which were worked out by hand first.

const march = (day: number) => `2027-03-${String(day).padStart(2, '0')}`;
const done = (answer: unknown) => {
  expect(answer).toMatchObject(OK);
  model.costs.run();
};
const ITEMS = ['SCREW', 'TUBE', 'TOP', 'FRAME', 'DESK'];
/** What each item is worth at the end of a day, and all of them. */
const worth = (day: string) => {
  const values = ITEMS.map((item) => Number(model.costs.onDay(item, day).value));
  return [...values, Number(values.reduce((all, one) => all + one, 0).toFixed(2))];
};
/** What the story said of a day while it was that day. */
const seen: Record<string, number[]> = {};
const goTo = (day: string) => {
  const today = model.ledger().at(-1)?.date;
  if (today) seen[today] = worth(today);
  moveTo(day);
};

/** CT-01 to CT-48. */
const tellMarch = () => {
  begin(true, { workOrderCosts: true });
  moveTo(march(1));
  for (const [code, decimals, batches] of [['TOP', 0, false], ['TUBE', 1, true], ['FRAME', 0, false]] as const) expect(model.saveItem({ code, unit: code === 'TUBE' ? 'metre' : 'piece', decimals, batches })).toEqual(OK);
  for (const code of ['COATING', 'DELIVERY']) expect(model.saveItem({ code, unit: 'piece', decimals: 0, kind: 'service' })).toEqual(OK);
  for (const code of ['METALCO', 'COATCO']) expect(model.saveSupplier({ code })).toEqual(OK);
  expect(model.saveBatch({ item: 'TUBE', number: 'T1' })).toEqual(OK);
  for (const [code, hourlyRate] of [['WELDING', 60], ['BENCH', 45]] as const) expect(model.making.saveWorkCenter({ code, hourlyRate })).toEqual(OK);
  expect(model.making.saveWorkCenter({ code: 'COATER', supplier: 'COATCO' })).toEqual(OK);
  recipe('FRAME 1', 'FRAME', [{ item: 'TUBE', quantity: 2.4, waste: 5, how: 'by hand', operation: 10 }], {
    operations: [{ number: 10, name: 'Weld', setup: 10, minutes: 6, reported: true, workCenter: 'WELDING' }, { number: 20, name: 'Coat', service: 'COATING', workCenter: 'COATER' }],
  });
  recipe('DESK 1', 'DESK', [{ item: 'FRAME', quantity: 1 }, { item: 'TOP', quantity: 1 }, { item: 'SCREW', quantity: 8, waste: 5 }], {
    operations: [{ number: 10, name: 'Assemble', setup: 20, minutes: 30, reported: true, workCenter: 'BENCH' }],
  });
  const tax = taxRate(10);
  const service = { warehouse: undefined, taxRate: tax };

  expect(model.save({ id: 'OPENING', type: 'receipt', reason: 'opening stock', to: 'MAIN', lines: [{ item: 'SCREW', quantity: 1000, unitCost: '0.05' }, { item: 'TOP', quantity: 2, unitCost: 18 }] })).toEqual(OK);
  done(model.post('OPENING'));
  sold('SO-1', [['DESK', 10, { price: 300, taxRate: tax }], ['SCREW', 1, { unit: 'box', price: 15, taxRate: tax }], ['DELIVERY', 1, { price: 50, ...service }]]);
  sold('SO-2', [['DESK', 4, { price: 320, discount: 5, taxRate: tax }]], { partner: 'SOUTH' });
  goTo(march(3));
  bought('TOPS', [['TOP', 13, { price: 20, taxRate: tax }]]);
  bought('TUBES', [['TUBE', 40, { price: 3, taxRate: tax }]], { partner: 'METALCO' });
  done(deliver([['SO-1', 2, 1, { unit: 'box' }], ['SO-1', 3, 1]]));
  goTo(march(8));
  done(receive([['TUBES', 1, 40, { batch: 'T1' }]], { partner: 'METALCO' }));
  toMake('FRAMES', 15, 'FRAME');
  done(issueFor('FRAMES', [['TUBE', 37.8, 'T1']]));
  goTo(march(10));
  done(did('FRAMES', 10, 15, 1, { minutes: 105 }));
  bought('COATINGS', [['COATING', 15, { price: 6, operation: { order: 'FRAMES', number: 20 }, ...service }]], { partner: 'COATCO' });
  expect(model.making.saveIssue({ id: 'SENT', kind: 'issue', order: 'FRAMES', warehouse: 'MAIN', operation: 20, pieces: 15, lines: [] })).toEqual(OK);
  done(model.making.postIssue('SENT'));
  done(receive([['TOPS', 1, 13]], { id: 'TOPS 1' }));
  done(sendBack('TOPS 1', [[1, 2, { replacement: true }]]));
  const accept = (what: string, patch: Parameters<typeof edit>[1], first: Parameters<typeof edit>[2]) => {
    const [bill] = pressBill(what);
    edit(bill, patch, first);
    expect(model.money.saveBill({ ...patch, ...savedWithTotal(bill) })).toEqual(OK);
    expect(model.money.acceptDifference(bill)).toEqual(OK);
    done(model.money.postBill(bill));
    return bill;
  };
  const tubes = accept('TUBES', { number: 'M-1' }, { price: '3.1' });
  goTo(march(15));
  expect(model.saveDocument({ id: 'COATED', kind: 'receipt', partner: 'COATCO', warehouse: 'MAIN', lines: [{ order: 'COATINGS', orderLine: 1, quantity: 14, scrapped: 1, reason: 'work' }] })).toEqual(OK);
  done(model.postDocument('COATED'));
  done(bringBack('FRAMES', [['TUBE', 1.8, 'T1']]));
  done(model.making.finish('FRAMES', { anyway: true }));
  expect(model.closeOrder('COATINGS')).toEqual(OK);
  done(receive([['TOPS', 1, 2]], { id: 'TOPS 2' }));
  const tops = pressBill('TOPS')[0];
  edit(tops, { number: 'T-1' });
  expect(model.money.saveBill({ ...savedWithTotal(tops), paper: '300.3', lines: [...savedWithTotal(tops).lines!, { category: 'Freight', price: 13, taxRate: tax }] })).toEqual(OK);
  done(model.money.postBill(tops));
  done(addCost('FREIGHT', ['TOPS 1', 'TOPS 2'], { bill: { bill: tops, line: 2 } }));
  toMake('DESKS', 14);
  goTo(march(17));
  done(did('DESKS', 10, 10, 0, { minutes: 320 }));
  done(did('DESKS', 10, 4, 0, { minutes: 115 }));
  done(model.making.finish('DESKS'));
  goTo(march(19));
  done(deliver([['SO-2', 1, 4]], { id: 'NEVER LOADED', partner: 'SOUTH' }));
  done(takeBack('NEVER LOADED'));
  done(deliver([['SO-1', 1, 6]]));
  const first = billed('SO-1');
  goTo(march(22));
  done(deliver([['SO-1', 1, 4]]));
  done(deliver([['SO-2', 1, 4]], { id: 'SOUTH', partner: 'SOUTH' }));
  const second = billed('SO-1');
  const south = billed('SO-2');
  const coated = accept('COATINGS', { number: 'C-1' }, { price: '6.5' });
  goTo(march(24));
  done(sendBack('SOUTH', [[1, 1]]));
  done(move('issue', [['DESK', 1]], { reason: 'scrap', note: 'Damaged on the way' }));
  const [credit] = pressCredit('SO-2');
  done(model.money.postBill(credit));
  paid('NORTH pays', '3371.5', [{ item: first, amount: '2051.5' }, { item: second, amount: 1320 }]);
  paid('SOUTH pays', 1000, [{ item: south, amount: 1000 }], { partner: 'SOUTH' });
  paid('METALCO is paid', '136.4', [{ item: tubes, amount: '136.4' }], { kind: 'paid', partner: 'METALCO' });
  paid('MILL is paid', '294.29', [{ item: tops, amount: '294.29', writeOff: '6.01', reason: 'early payment discount' }], { kind: 'paid', partner: 'MILL' });
  expect(model.money.open(coated)).toBe('100.1');
  goTo(march(26));
  done(countOf('SCREW', 680));
  bought('BOXES', [['SCREW', 2, { unit: 'box', price: 12, taxRate: tax }]], { partner: 'METALCO' });
  done(receive([['BOXES', 1, 2, { unit: 'box' }]], { partner: 'METALCO' }));
  sold('SO-3', [['SCREW', 1, { unit: 'box', price: 15, taxRate: tax }]]);
  done(deliver([['SO-3', 1, 1, { unit: 'box' }]]));
  goTo('2027-04-01');
};
const savedWithTotal = (id: string) => ({ ...asSaved(id), paper: model.money.showBill(id).total });

describe('the month of the company test with 4C and without 5C', () => {
  beforeAll(() => {
    tellMarch();
    model.costs.run();
  });

  it('what the goods are worth at the end of each day, on that day and when it is asked for later', () => {
    const days = {
      1: [50, 0, 36, 0, 0, 86],
      3: [40, 0, 36, 0, 0, 76],
      8: [40, 6.6, 36, 0, 0, 82.6],
      10: [40, 6.82, 256, 0, 0, 302.82],
      15: [40, 12.4, 309, 216.6, 0, 578],
      17: [34.1, 12.4, 20.6, 0, 837.15, 904.25],
      19: [34.1, 12.4, 20.6, 0, 478.37, 545.47],
      22: [34.1, 12.4, 20.6, 0, 0, 67.1],
      24: [34.1, 12.4, 20.6, 0, 0, 67.1],
      26: [47.25, 12.4, 20.6, 0, 0, 80.25],
    };
    const all = Object.fromEntries(Object.entries(days).map(([day, values]) => [march(Number(day)), values]));
    expect(seen).toEqual(all);
    expect(Object.fromEntries(Object.keys(all).map((day) => [day, worth(day)]))).toEqual(all);
    expect(ITEMS.map((item) => onHand(item))).toEqual(['880', '4', '1', '0', '0']);
  });
  it('what the orders cost', () => {
    expect(['FRAMES', 'DESKS'].map((order) => model.costs.making.cost(order))).toEqual([
      { material: '111.6', work: '105', outside: '0', together: '216.6' }, { material: '510.9', work: '326.25', outside: '0', together: '837.15' },
    ]);
    expect(model.costs.missing()).toEqual([]);
  });
  it('what was earned', () => {
    expect(model.costs.margins()!.map(({ amount, cost, margin }) => [amount, cost, margin])).toEqual([
      ['1800', '358.78', '1441.22'], ['15', '10', '5'], ['50', '0', '50'], ['1200', '239.19', '960.81'], ['1216', '239.17', '976.83'], ['-304', '-59.79', '-244.21'],
    ]);
  });
  it('the month in figures and the cost journal', () => {
    expect([model.close(march(31)), model.closeAccounts(march(31))]).toEqual([OK, OK]);
    expect(model.costs.figures(march(1), march(31))).toMatchObject({
      start: '0', end: '80.25', receivedNotBilled: '24', billedNotHere: '0', deliveredNotBilledAtCost: '10.74', cameBackStillBilledAtCost: '0',
      changes: { 'opening stock': '86', bought: '449.08', 'sent back to suppliers': '-41.08', 'added cost': '13', sold: '-798.09', scrap: '-59.8', counts: '-0.11', production: '431.25' },
    });
    expect(model.costs.export()).toEqual([{
      through: march(31),
      lines: {
        stock: '80.25', scrap: '59.8', 'count differences': '0.11', 'delivered, not billed': '10.74', 'cost of goods': '403.35',
        production: '-431.25', 'opening stock': '-86', 'received, not billed': '-24', Freight: '-13',
      },
    }]);
  });
});
