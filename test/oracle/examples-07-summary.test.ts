import { beforeEach, describe, expect, it } from 'vitest';
import { batch, countOf, deliver, draftDocument, model, move, moveTo, OK, sendBack, sold } from './bench';
import { addCost, begin, billed, plain, received } from './cost-bench';
import { bringBack, issueFor, without } from './making-bench';
import { createModel, type Movement, type Period } from './model';
import type { PermissionSet } from './roles';

// The model against EX-07-01 to 20 of docs/stages/07/examples.md: the stock summary by period (part 7A). Each number of an example is the example's.
// A number of a page that is not 0 and not named by the answer fails.

const NOVEMBER: Period = { from: '2026-11-01', through: '2026-11-30' };
const DECEMBER: Period = { from: '2026-12-01', through: '2026-12-31' };
const day = (monthDay: string) => `2026-${monthDay}`;
const done = (answer: unknown) => expect(answer).toMatchObject(OK);

beforeEach(() => {
  begin();
  done(model.saveItem({ code: 'BOARD', unit: 'piece', decimals: 0 }));
});

type Named = Record<string, string | number>;
/** Leaves out what is 0, as the answers of the examples do. */
const named = (line: object) => Object.fromEntries(Object.entries(line).filter(([, value]) => value !== '0'));
const text = (line: Named) => Object.fromEntries(Object.entries(line).map(([name, value]) => [name, String(value)]));
/** *Stock Summary*: its lines, each as the item and what is not 0. */
const says = (period: Period, ...lines: Named[]) => expect(model.summary.byItem(period)!.map(named)).toEqual(lines.map(text));
const four = (...[atStart, inwards, out, atEnd]: (number | string)[]) => text({ atStart, in: inwards, out, atEnd });
/** *Stock Summary at Cost*, for one item. */
const costs = (period: Period, item: string, quantity: ReturnType<typeof four>, value: ReturnType<typeof four>) => {
  expect(model.summary.atCost({ ...period, item })).toEqual({ lines: [{ item, quantity, value }], total: value });
};
const takeIn = (id: string, item: string, quantity: number, date: string, unitCost?: number, rest: Partial<Movement> = {}) => received(id, [[item, quantity, unitCost]], { date, ...rest });
const opening = (id: string, item: string, quantity: number, date: string, unitCost?: number) => takeIn(id, item, quantity, date, unitCost, { reason: 'opening stock', partner: undefined });
const takeOut = (id: string, item: string, quantity: number, date: string, reason: Movement['reason'] = 'sale', rest: Partial<Movement> = {}) =>
  done(move('issue', [[item, quantity]], { id, reason, date, note: 'As told', ...rest }));

/** EX-07-01. */
const theMonth = () => {
  opening('I', 'DESK', 20, day('10-10'), 100);
  sold('O', [['DESK', 50, { price: 200 }]], { date: day('10-01'), reserve: 'by hand' });
  const delivered = (id: string, quantity: number, date: string) => done(deliver([['O', 1, quantity]], { id, date }));
  delivered('D1', 4, day('10-25'));
  takeIn('R', 'DESK', 10, day('11-03'), 130);
  delivered('D2', 6, day('11-10'));
  done(sendBack('D2', [[1, 1]], { date: day('11-12') }));
  takeOut('S', 'DESK', 1, day('11-15'), 'scrap');
  done(move('transfer', [['DESK', 5]], { id: 'T', date: day('11-20') }));
  return { delivered, last: () => delivered('D3', 3, day('12-02')) };
};

describe('EX-07-01 to 03, 10, 15 and 19 the same month', () => {
  let month: ReturnType<typeof theMonth>;
  beforeEach(() => {
    month = theMonth();
  });
  it('EX-07-01 in quantities', () => {
    month.last();
    says(NOVEMBER, { item: 'DESK', atStart: 16, bought: 10, sold: 5, otherOut: 1, atEnd: 20 });
    says(DECEMBER, { item: 'DESK', atStart: 20, sold: 3, atEnd: 17 });
  });
  it('EX-07-02 at cost', () => {
    month.last();
    costs(NOVEMBER, 'DESK', four(16, 10, 6, 20), four(1600, 1300, '669.23', '2230.77'));
    costs(DECEMBER, 'DESK', four(20, 0, 3, 17), four('2230.77', 0, '334.62', '1896.15'));
    const row = model.ledger().find(({ document }) => document === 'S')!.row;
    expect(model.costs.valueRows().filter((one) => one.row === row).map(({ amount }) => amount)).toEqual(['-111.54']);
  });
  it('EX-07-03 by warehouse', () => {
    month.last();
    const main = { item: 'DESK', warehouse: 'MAIN', atStart: '16', bought: '10', sold: '5', otherOut: '1', movedOut: '5', atEnd: '15' };
    const shop = { item: 'DESK', warehouse: 'SHOP', movedIn: '5', atEnd: '5' };
    expect(model.summary.byWarehouse(NOVEMBER)!.map(named)).toEqual([main, shop]);
    expect(model.summary.byWarehouse({ ...NOVEMBER, warehouse: 'SHOP' })!.map(named)).toEqual([shop]);
  });
  it('EX-07-10 entered late', () => {
    month.last();
    month.delivered('late', 2, day('11-28'));
    says(NOVEMBER, { item: 'DESK', atStart: 16, bought: 10, sold: 7, otherOut: 1, atEnd: 18 });
    says(DECEMBER, { item: 'DESK', atStart: 18, sold: 3, atEnd: 15 });
    costs(NOVEMBER, 'DESK', four(16, 10, 8, 18), four(1600, 1300, '892.31', '2007.69'));
    costs(DECEMBER, 'DESK', four(18, 0, 3, 15), four('2007.69', 0, '334.62', '1673.07'));
  });
  it('EX-07-15 without a first day', () => {
    month.last();
    const { through } = NOVEMBER;
    says({ through }, { item: 'DESK', bought: 10, otherIn: 20, sold: 9, otherOut: 1, atEnd: 20 });
    costs({ through }, 'DESK', four(0, 30, 10, 20), four(0, 3300, '1069.23', '2230.77'));
    // Without a last day it ends today.
    says({ from: day('12-01') }, { item: 'DESK', atStart: 20, sold: 3, atEnd: 17 });
  });
  it('EX-07-19 before the costing job has run', () => {
    // The model has no value rows that wait: what *at Cost* says before the run is what it said before the delivery.
    says(DECEMBER, { item: 'DESK', atStart: 20, atEnd: 20 });
    costs(DECEMBER, 'DESK', four(20, 0, 0, 20), four('2230.77', 0, 0, '2230.77'));
    month.last();
    says(DECEMBER, { item: 'DESK', atStart: 20, sold: 3, atEnd: 17 });
    costs(DECEMBER, 'DESK', four(20, 0, 3, 17), four('2230.77', 0, '334.62', '1896.15'));
  });
});

it('EX-07-04 a receipt reversed in the next month', () => {
  takeIn('R', 'BOARD', 10, day('11-20'), 50);
  done(model.reverse('R', 'V', { date: day('12-02') }));
  says(NOVEMBER, { item: 'BOARD', bought: 10, atEnd: 10 });
  costs(NOVEMBER, 'BOARD', four(0, 10, 0, 10), four(0, 500, 0, 500));
  says(DECEMBER, { item: 'BOARD', atStart: 10, bought: -10 });
  costs(DECEMBER, 'BOARD', four(10, -10, 0, 0), four(500, -500, 0, 0));
});

it('EX-07-05 the bill comes later and is higher', () => {
  takeIn('R', 'DESK', 10, day('11-05'), 100);
  takeOut('S', 'DESK', 4, day('11-10'));
  billed('B', [{ goods: plain('R'), quantity: 10, amount: 1100 }], { date: day('12-02') });
  costs(DECEMBER, 'DESK', four(6, 0, 0, 6), four(600, 100, 40, 660));
  // The page of quantities has the item too: it is in stock.
  says(DECEMBER, { item: 'DESK', atStart: 6, atEnd: 6 });
});

it('EX-07-06 counts, and the reason other', () => {
  moveTo(day('10-05'));
  opening('I', 'BOARD', 10, day('10-05'), 10);
  moveTo(day('11-05'));
  done(countOf('BOARD', 12));
  moveTo(day('11-08'));
  done(countOf('BOARD', 9));
  moveTo(day('12-23'));
  takeIn('R', 'BOARD', 4, day('11-09'), undefined, { reason: 'other', partner: undefined });
  done(model.reverse('R', 'V', { date: day('11-10') }));
  says(NOVEMBER, { item: 'BOARD', atStart: 10, otherIn: 2, otherOut: 3, atEnd: 9 });
  costs(NOVEMBER, 'BOARD', four(10, 2, 3, 9), four(100, 20, 30, 90));
});

const madeAndBroughtBack = () => {
  opening('I7', 'BOARD', 30, day('10-01'), 5);
  without('W', 'TABLE', 10, [{ item: 'BOARD', quantity: 2, how: 'by hand' }]);
  done(issueFor('W', [['BOARD', 12]], { id: 'W1', date: day('11-04') }));
  takeOut('U', 'BOARD', 4, day('11-05'), 'own use');
  done(bringBack('W', [['BOARD', 2]], { id: 'W2', date: day('11-09') }));
  takeIn('K', 'BOARD', 1, day('11-10'), undefined, { reason: 'brought back', partner: undefined });
};
describe('making', () => {
  beforeEach(() => done(model.saveItem({ code: 'TABLE', unit: 'piece', decimals: 0 })));
  it('EX-07-07 two ways of bringing back', () => {
    madeAndBroughtBack();
    says(NOVEMBER, { item: 'BOARD', atStart: 30, otherIn: 1, usedInMaking: 10, otherOut: 4, atEnd: 17 });
    costs(NOVEMBER, 'BOARD', four(30, 1, 14, 17), four(150, 5, 70, 85));
  });
  it('EX-07-09 it agrees with the month in figures', () => {
    theMonth();
    madeAndBroughtBack();
    for (const last of [day('10-31'), day('11-30')]) {
      done(model.close(last));
      model.costs.run();
      done(model.closeAccounts(last));
    }
    const { total } = model.summary.atCost(NOVEMBER)!;
    expect(total).toEqual(four(1750, 1305, '739.23', '2315.77'));
    expect(model.costs.closings().at(-1)).toMatchObject({
      start: '1750', end: '2315.77',
      changes: { bought: '1300', sold: '-557.69', scrap: '-111.54', 'own use': '-20', 'brought back': '5', production: '-50' },
    });
  });
});

it('EX-07-08 which items are listed', () => {
  for (const code of ['A', 'B', 'C', 'D', 'E']) done(model.saveItem({ code, unit: 'piece', decimals: 0 }));
  takeIn('RA', 'A', 5, day('10-10'), 1);
  takeIn('RC', 'C', 4, day('11-03'), 1);
  takeOut('SC', 'C', 4, day('11-09'));
  takeIn('RD', 'D', 6, day('10-10'), 1);
  takeOut('SD', 'D', 6, day('10-12'));
  takeIn('RE', 'E', 7, day('11-04'), 1);
  done(model.reverse('RE', 'VE', { date: day('11-05') }));
  says(NOVEMBER, { item: 'A', atStart: 5, atEnd: 5 }, { item: 'C', bought: 4, sold: 4 });
});

it('EX-07-11 by batch', () => {
  for (const number of ['B1', 'B2']) batch(number);
  const glue = (id: string, number: string, quantity: number, date: string) =>
    done(move('receipt', [['GLUE', quantity, number]], { id, date, partner: 'MILL', note: 'As told' }));
  glue('R1', 'B1', 5, day('10-08'));
  glue('R2', 'B2', 8.5, day('11-10'));
  done(move('issue', [['GLUE', 3, 'B1']], { id: 'S', date: day('11-12') }));
  done(move('transfer', [['GLUE', 2, 'B2']], { id: 'T', date: day('11-13') }));
  takeIn('RB', 'BOARD', 1, day('11-10'), 1);
  expect(model.summary.byBatch(NOVEMBER)!.map(named)).toEqual([
    { item: 'GLUE', batch: 'B1', atStart: '5', sold: '3', atEnd: '2' }, { item: 'GLUE', batch: 'B2', bought: '8.5', atEnd: '8.5' },
  ]);
});

it('EX-07-12 another unit', () => {
  done(model.save({ id: 'R', type: 'receipt', reason: 'purchase', to: 'MAIN', partner: 'MILL', date: day('11-06'), lines: [{ item: 'SCREW', quantity: 2, unit: 'box' }] }));
  done(model.post('R'));
  takeOut('S', 'SCREW', 30, day('11-07'));
  says(NOVEMBER, { item: 'SCREW', bought: 400, sold: 30, atEnd: 370 });
});

it('EX-07-13 freight', () => {
  takeIn('R', 'DESK', 10, day('11-05'), 100);
  takeOut('S', 'DESK', 4, day('11-08'));
  done(addCost('F', ['R'], { amount: 50, date: day('11-20') }));
  done(model.close(day('11-30')));
  model.costs.run();
  done(model.closeAccounts(day('11-30')));
  costs(NOVEMBER, 'DESK', four(0, 10, 4, 6), four(0, 1050, 420, 630));
  expect(model.costs.closings().at(-1)).toMatchObject({ end: '630', changes: { bought: '1000', 'added cost': '50', sold: '-420' } });
});

it('EX-07-14 sent back to the supplier', () => {
  takeIn('R', 'BOARD', 10, day('10-20'), 10);
  takeOut('B', 'BOARD', 3, day('11-06'), 'returned to supplier', { partner: 'MILL' });
  says(NOVEMBER, { item: 'BOARD', atStart: 10, bought: -3, atEnd: 7 });
  costs(NOVEMBER, 'BOARD', four(10, -3, 0, 7), four(100, -30, 0, 70));
});

it('EX-07-16 who sees what', () => {
  opening('I', 'DESK', 1, day('11-01'), 1);
  const pages = (...by: PermissionSet[]) => [model.summary.byItem({}, by), model.summary.byWarehouse({}, by), model.summary.byBatch({}, by), model.summary.atCost({}, by)].map((page) => page !== null);
  const three = [true, true, true, false];
  for (const one of ['clerk', 'production'] as const) {
    expect(pages(one)).toEqual(three);
    expect(pages(one, 'sees costs')).toEqual([true, true, true, true]);
  }
  for (const one of ['manager', 'accounts', 'accounts manager'] as const) expect(pages(one)).toEqual([true, true, true, true]);
  for (const by of [['sales'], ['purchasing'], ['sales', 'sees costs'], ['sees costs']] satisfies PermissionSet[][]) expect(pages(...by)).toEqual([false, false, false, false]);
  const all: PermissionSet[] = ['clerk', 'production', 'manager', 'accounts', 'accounts manager', 'sales', 'purchasing', 'sees costs'];
  expect(all.filter((one) => model.summary.mayExport('quantities', [one]))).toEqual(['manager']);
  expect(all.filter((one) => model.summary.mayExport('at cost', [one]))).toEqual(['manager', 'accounts', 'accounts manager']);
});

it('EX-07-17 a delivery and a transfer reversed in the next month', () => {
  opening('I', 'DESK', 20, day('10-10'), 100);
  sold('O', [['DESK', 6, { price: 200 }]], { date: day('10-10') });
  const delivery = draftDocument('delivery', [['O', 1, 6]], { date: day('11-10') });
  done(model.postDocument(delivery));
  done(move('transfer', [['DESK', 5]], { id: 'T', date: day('11-20') }));
  done(model.reverseDocument(delivery, 'V1', { date: day('12-02') }));
  done(model.reverse('T', 'V2', { date: day('12-03') }));
  says(DECEMBER, { item: 'DESK', atStart: 14, sold: -6, atEnd: 20 });
  costs(DECEMBER, 'DESK', four(14, 0, -6, 20), four(1400, 0, -600, 2000));
  expect(model.summary.byWarehouse(DECEMBER)!.map(named)).toEqual([
    { item: 'DESK', warehouse: 'MAIN', atStart: '9', sold: '-6', movedOut: '-5', atEnd: '20' }, { item: 'DESK', warehouse: 'SHOP', atStart: '5', movedIn: '-5' },
  ]);
});

it('EX-07-18 made, without a cost', () => {
  takeIn('M', 'BOARD', 4, day('11-06'), undefined, { reason: 'made', partner: undefined });
  takeOut('S', 'BOARD', 1, day('11-07'), 'sample');
  says(NOVEMBER, { item: 'BOARD', made: 4, otherOut: 1, atEnd: 3 });
  costs(NOVEMBER, 'BOARD', four(0, 4, 1, 3), four(0, 0, 0, 0));
  expect(model.costs.missing().map(({ item }) => item)).toEqual(['BOARD']);
});

// Points of the rules that no example reaches.
it('an item group has the groups below it, and the value is there where no quantity moved', () => {
  model.saveGroup('ALL');
  model.saveGroup('WOOD', 'ALL');
  done(model.saveItem({ code: 'PLANK', unit: 'piece', decimals: 0, group: 'WOOD' }));
  takeIn('R', 'PLANK', 2, day('11-05'), 10);
  takeIn('S', 'BOARD', 2, day('11-05'), 10);
  takeOut('U', 'PLANK', 2, day('11-06'));
  for (const group of ['ALL', 'WOOD']) says({ ...NOVEMBER, group }, { item: 'PLANK', bought: 2, sold: 2 });
  // All left in November; the bill of December raises what came in and what went out, and the page of quantities has no line.
  billed('B', [{ goods: plain('R'), quantity: 2, amount: 24 }], { date: day('12-02') });
  says({ ...DECEMBER, group: 'ALL' });
  costs(DECEMBER, 'PLANK', four(0, 0, 0, 0), four(0, 4, 4, 0));
});

it('without a last day a period ends on the day of the company, not of UTC', () => {
  const far = createModel({ now: () => Date.parse('2026-12-23T12:00:00Z'), timeZone: 'Pacific/Auckland' });
  done(far.saveItem({ code: 'BOARD', unit: 'piece', decimals: 0 }));
  far.saveWarehouse('MAIN');
  done(far.save({ id: 'R', type: 'receipt', reason: 'found', to: 'MAIN', date: day('12-24'), note: 'As told', lines: [{ item: 'BOARD', quantity: 3 }] }));
  done(far.post('R'));
  expect(far.summary.byItem({})!.map(named)).toEqual([text({ item: 'BOARD', otherIn: 3, atEnd: 3 })]);
});

it('converted is other in and other out, and its reversal lowers both (rule 371)', () => {
  takeIn('R', 'DESK', 10, day('11-03'), 10);
  const lines = [{ side: 'out' as const, item: 'DESK', quantity: 4 }, { side: 'in' as const, item: 'BOARD', quantity: 8 }];
  done(model.converting.save({ id: 'V', warehouse: 'MAIN', date: day('11-10'), lines }));
  done(model.converting.post('V'));
  says(NOVEMBER, { item: 'BOARD', otherIn: 8, atEnd: 8 }, { item: 'DESK', bought: 10, otherOut: 4, atEnd: 6 });
  costs(NOVEMBER, 'BOARD', four(0, 8, 0, 8), four(0, 40, 0, 40));
  done(model.converting.reverse('V', 'V reversed', { date: day('12-02') }));
  says(DECEMBER, { item: 'BOARD', atStart: 8, otherIn: -8 }, { item: 'DESK', atStart: 6, otherOut: -4, atEnd: 10 });
  costs(DECEMBER, 'DESK', four(6, 0, -4, 10), four(60, 0, -40, 100));
});

it('EX-07-20 the days the wrong way round', () => {
  theMonth();
  const wrong: Period = { from: '2026-12-31', through: '2026-12-01' };
  for (const page of [model.summary.byItem, model.summary.byWarehouse, model.summary.byBatch, model.summary.atCost]) {
    expect(() => page(wrong)).toThrow(/2026-12-31.*2026-12-01/);
    expect(page({ from: '2026-12-01', through: '2026-12-01' })).not.toBeNull();
  }
});
it('rule 301: without a last day a period ends today, so it cannot begin tomorrow', () => {
  expect(() => model.summary.byItem({ from: '2100-01-01' })).toThrow(/2100-01-01/);
});
