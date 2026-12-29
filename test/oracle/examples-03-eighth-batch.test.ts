import { beforeEach, describe, expect, it } from 'vitest';
import { deliver, model, moveTo, OK, receive, refusedBy, sold } from './bench';
import { addCost, begin, billed, billReversed, credited, issued, ordered, plain, received } from './cost-bench';
import type { Journal } from './model';
import { credit, goodwill, open, opening, owes, paid, taxRate, paper, write } from './money-bench';

// The model against EX-03-240 to 242 and 244 to 247 of docs/stages/03/examples.md, which came with the eighth batch of additions, on 28
// December. Each number below is the example's. Of 244 the approval of large payments is not here: this model has none, so a write-off
// that Accounts may not undo stands for the payment.

beforeEach(() => begin());

const done = (answer: unknown) => expect(answer).toMatchObject(OK);
const on = (day: string) => `2027-${day}`;
const RNB = 'received, not billed';
/** Stock first, with the costs worked out, and then the accounts. */
const closeAccounts = (day: string) => {
  done(model.close(on(day)));
  model.costs.run();
  return model.closeAccounts(on(day));
};
const closed = (...days: string[]) => days.forEach((day) => done(closeAccounts(day)));
const reopened = (day: string) => {
  done(model.closeAccounts(on(day)));
  done(model.close(on(day)));
};
/** The rows of journals: the day closed, the day of the entry and what it books. */
const rows = (journals: Journal[]) => journals.map(({ through, date = through, lines }) => [through.slice(5), date.slice(5), lines]);
let exports = 0;
beforeEach(() => void (exports = 0));
const exported = (day: string) => {
  const id = `E${++exports}`;
  done(model.money.makeExport(id, on(day)));
  return model.money.exported(id);
};
const journalsOf = (day: string) => rows(exported(day).journals);
const closedAndExported = (day: string) => {
  closed(day);
  return journalsOf(day);
};

describe('EX-03-240 closed through a day in between', () => {
  const opposite = (lines: Record<string, string>) => Object.fromEntries(Object.entries(lines).map(([account, amount]) => [account, amount.startsWith('-') ? amount.slice(1) : `-${amount}`]));
  /** What the journals of all exports come to for stock. */
  const stockOn = (...days: string[]) => days.map((day) => model.money.exports().filter(({ status }) => status === 'made')
    .flatMap(({ id }) => model.money.exported(id).journals).filter(({ through, date = through }) => date <= on(day)).reduce((sum, { lines }) => sum + Number(lines.stock ?? 0), 0));
  /** Stock, *delivered, not billed* and cost of goods, which is for all 10 from the first journal on. */
  const goods = (stock: number, delivered: number, rest: Record<string, string> = {}) => ({ stock: String(stock), ...rest, 'delivered, not billed': String(delivered), 'cost of goods': '-1000' });
  const left = { stock: '-100', 'delivered, not billed': '100' };
  const NONE = {};
  const scrapped = () => issued('S', [['DESK', 1]], { reason: 'scrap', date: on('01-18') });

  beforeEach(() => {
    moveTo(on('03-10'));
    done(model.saveOrder({ id: 'P', kind: 'purchase', partner: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: 100, warehouse: 'MAIN' }] }));
    done(model.confirm('P'));
    done(receive([['P', 1, 10]], { date: on('01-05') }));
    billed('B', [{ goods: ordered('P'), quantity: 10, amount: 1000 }], { date: on('01-09') });
    sold('A', [['DESK', 10]]);
    for (const [quantity, day] of [[4, '01-12'], [2, '01-25'], [1, '02-09']] as const) done(deliver([['A', 1, quantity]], { date: on(day) }));
  });
  const twoMonths = () => {
    expect(closedAndExported('01-31')).toEqual([['01-31', '01-31', goods(400, 600)]]);
    expect(closedAndExported('02-28')).toEqual([['02-28', '02-28', left]]);
    reopened('01-15');
  };

  it('nothing is changed, and then a DESK is scrapped', () => {
    twoMonths();
    expect(closedAndExported('01-20')).toEqual([['01-20', '01-20', goods(600, 400)], ['01-20', '01-31', opposite(goods(600, 400))]]);
    expect(stockOn('01-20', '01-31', '02-28')).toEqual([600, 400, 300]);
    expect(closedAndExported('01-31')).toEqual([['01-31', '01-31', NONE]]);
    expect(stockOn('01-20', '01-31', '02-28')).toEqual([600, 400, 300]);
    expect(closedAndExported('02-10')).toEqual([['02-10', '02-10', left], ['02-10', '02-28', opposite(left)]]);
    expect(stockOn('01-20', '01-31', '02-10', '02-28')).toEqual([600, 400, 300, 300]);
    expect(closedAndExported('02-28')).toEqual([['02-28', '02-28', NONE]]);
    expect(stockOn('01-20', '01-31', '02-10', '02-28')).toEqual([600, 400, 300, 300]);
    reopened('01-15');
    scrapped();
    expect(closedAndExported('01-20')).toEqual([['01-20', '01-20', { stock: '-100', scrap: '100' }]]);
    const after = [500, 300, 200, 200];
    expect(stockOn('01-20', '01-31', '02-10', '02-28')).toEqual(after);
    for (const day of ['01-31', '02-10', '02-28']) expect(closedAndExported(day)).toEqual([[day, day, NONE]]);
    expect(stockOn('01-20', '01-31', '02-10', '02-28')).toEqual(after);
  });

  it('a DESK is scrapped before the day in between is closed', () => {
    twoMonths();
    scrapped();
    const first = goods(500, 400, { scrap: '100' });
    expect(closedAndExported('01-20')).toEqual([['01-20', '01-20', first], ['01-20', '01-31', opposite(first)]]);
    expect(stockOn('01-20', '01-31', '02-28')).toEqual([500, 400, 300]);
    expect(closeAccounts('02-28')).toMatchObject({ ok: false, rule: 87, says: expect.stringContaining(on('01-31')) });
    expect(closedAndExported('01-31')).toEqual([['01-31', '01-31', { stock: '-100', scrap: '100' }]]);
    expect(stockOn('01-31', '02-28')).toEqual([300, 200]);
    expect(closedAndExported('02-28')).toEqual([['02-28', '02-28', NONE]]);
    expect(stockOn('01-31', '02-28')).toEqual([300, 200]);
  });

  it('one export for both closings, taken back and made again', () => {
    twoMonths();
    scrapped();
    closed('01-20', '01-31');
    const first = goods(500, 400, { scrap: '100' });
    const expected = [['01-20', '01-20', first], ['01-20', '01-31', opposite(first)], ['01-31', '01-31', { stock: '-100', scrap: '100' }]];
    expect(journalsOf('01-31')).toEqual(expected);
    done(model.money.takeBackExport(`E${exports}`));
    expect(journalsOf('01-31')).toEqual(expected);
    expect(model.money.exports().at(-1)!.closings).toEqual([on('01-20'), on('01-31')]);
  });

  it('two months closed in one step', () => {
    expect(closedAndExported('02-28')).toEqual([['02-28', '02-28', goods(300, 700)]]);
    reopened('01-15');
    expect(closedAndExported('01-20')).toEqual([['01-20', '01-20', goods(600, 400)], ['01-20', '02-28', opposite(goods(600, 400))]]);
  });
});

it('EX-03-241 which way a write-off goes', () => {
  moveTo(on('01-20'));
  const off: Record<string, number> = {};
  const writeOff = (item: string, amount: number) => {
    expect(model.money.writeOff([{ item, amount }], 'bank charge')).toEqual(OK);
    off[item] = model.money.matches().at(-1)!.number;
  };
  const itemOf = (document: string) => model.money.items(document === 'IN' || document === 'DEPOSIT' ? 'purchase' : 'sales').find((one) => one.document === document)!.id;
  owes('OUT', 5);
  paid('MORE', 5);
  goodwill('CREDIT', 30);
  done(opening('OLD', 60));
  done(opening('OLD CREDIT', -40));
  owes('IN', 5, { side: 'purchase' });
  paid('DEPOSIT', 49, [], { kind: 'paid' });
  const documents: [string, number][] = [['OUT', 5], ['MORE', 5], ['CREDIT', 5], ['OLD', 60], ['OLD CREDIT', 40], ['IN', 5], ['DEPOSIT', 49]];
  for (const [document, amount] of documents) writeOff(itemOf(document), amount);
  const first = exported('01-20');
  expect(first.matches.map(({ amount, isUndo }) => [amount, isUndo])).toEqual([['5', false], ['-5', false], ['-5', false], ['60', false], ['-40', false], ['5', false], ['-49', false]]);
  expect(first.bills.find(({ id }) => id === 'CREDIT')).toMatchObject({ kind: 'credit', total: '30' });
  moveTo(on('02-10'));
  for (const document of ['OUT', 'OLD CREDIT']) done(model.money.undo(off[itemOf(document)]));
  expect(exported('02-10').matches.map(({ amount, isUndo }) => [amount, isUndo])).toEqual([['-5', true], ['40', true]]);
});

describe('EX-03-242 opened after it was closed', () => {
  beforeEach(() => {
    moveTo(on('02-05'));
    done(model.close(on('01-30')));
  });
  const accounts = (...days: string[]) => days.forEach((day) => done(model.closeAccounts(on(day))));
  const bill = () => owes('B', 100, { date: on('01-08') });
  /** From where the newest closing runs, through which day, and what was billed in it. */
  const last = () => {
    const { from, through } = model.costs.closings().at(-1)!;
    return [from, through, model.money.monthOfMoney(from ?? '2026-01-01', through).sales.billed];
  };

  it('to a day before the last one of a closing, which counts no more', () => {
    accounts('01-10', '01-05');
    bill();
    accounts('01-30', '01-10', '01-30');
    expect(last()).toEqual([null, on('01-30'), '100']);
    const stored = model.costs.closings().length;
    accounts('01-30');
    expect(model.costs.closings()).toHaveLength(stored);
  });
  it('and closed through the same day again', () => {
    accounts('01-10', '01-05');
    bill();
    accounts('01-10');
    expect(last()).toEqual([null, on('01-10'), '100']);
    accounts('01-30');
    expect(last()).toEqual([on('01-11'), on('01-30'), '0']);
  });
  it('to the last day of a closing, which still counts', () => {
    accounts('01-05');
    bill();
    accounts('01-30', '01-05', '01-30');
    expect(last()).toEqual([on('01-06'), on('01-30'), '100']);
  });
});

describe('EX-03-244 two ticked, and one of them refused', () => {
  const opened = () => open(...model.money.items('purchase').map(({ id }) => id));
  beforeEach(() => {
    owes('B', 500, { side: 'purchase' });
    done(credit('B', { amount: 120 }, { id: 'C' }));
    if (model.money.matches().length === 0) done(model.money.match(model.money.items('purchase').map(({ id }) => id)));
    done(model.money.writeOff([{ item: model.money.items('purchase').find(({ document }) => document === 'B')!.id }], 'will not be paid', ['accounts manager']));
  });

  it('none is undone, and the message names the one that is refused', () => {
    const before = opened();
    const answer = model.money.undo([1, 2], ['accounts']);
    expect(answer).toMatchObject({ ok: false, rule: 'role', says: expect.stringMatching(/^Match 2: /) });
    expect(opened()).toEqual(before);
    done(model.money.undo([1, 2], ['accounts manager']));
    expect(opened()).toEqual(['500', '-120']);
    expect(model.money.undo([1, 2])).toMatchObject({ ok: false, rule: 66, says: expect.stringMatching(/Match 1: .*Match 2: /) });
  });
  it('the two entries of one match', () => {
    done(model.money.undo([1, 1], ['accounts']));
    expect(opened()).toEqual(['120', '-120']);
  });
});

describe('EX-03-245 the account was changed after the export', () => {
  const freight = (account: string) => done(model.money.saveCategory({ code: 'Freight', account }));
  const costOfGoods = (account: string) => model.money.saveSettingsAccounts({ 'cost of goods': account });
  const linesOf = ({ lines }: ReturnType<typeof exported>) => lines.map(({ bill, account, amount }) => [bill, account, amount]);
  const added = (id: string, bill: string, date: string) => done(addCost(id, ['R'], { bill: { bill, line: 1 }, date: on(date) }));
  beforeEach(() => {
    moveTo(on('01-10'));
    received('R', [['DESK', 10, 100]], { date: '2026-12-10' });
    billed('D', [{ goods: plain('R'), quantity: 10, amount: 1000 }], { date: '2026-12-12' });
    costOfGoods('5000');
    done(model.close('2026-12-31'));
    model.costs.run();
    done(model.closeAccounts('2026-12-31'));
    done(model.money.makeExport('December', '2026-12-31'));
    expect(linesOf(model.money.exported('December'))).toEqual([['D', '5000', '1000']]);
    freight('6000');
    billed('F', [{ category: 'Freight', amount: 50 }], { date: on('01-10') });
    expect(linesOf(exported('01-10'))).toEqual([['F', '6000', '50']]);
    freight('6100');
    moveTo(on('02-05'));
  });

  it('a cost is added, and later taken off again', () => {
    added('X', 'F', '01-12');
    expect(closedAndExported('01-31')).toEqual([['01-31', '01-31', { stock: '50', 6000: '-50' }]]);
    done(model.costs.reverse('X', { date: on('02-05') }));
    billed('G', [{ category: 'Freight', amount: 20 }], { date: on('02-05') });
    moveTo(on('03-02'));
    added('Y', 'G', '02-06');
    closed('02-28');
    const february = exported('02-28');
    expect(linesOf(february)).toEqual([['G', '6100', '20']]);
    expect(rows(february.journals)).toEqual([['02-28', '02-28', { stock: '-30', 6000: '50', 6100: '-20' }]]);
  });
  it('the bill is reversed', () => {
    billReversed('F', on('02-04'));
    expect(linesOf(exported('02-05'))).toEqual([['F reversed', '6000', '-50']]);
  });
  it('a part of the bill is credited, and the credit is reversed', () => {
    credited('C', [{ bill: 'F', amount: 20 }], { date: on('02-04') });
    expect(linesOf(exported('02-05'))).toEqual([['C', '6000', '20']]);
    // Not of the example: the credit went out on 6000, so its reversal does.
    moveTo(on('03-02'));
    billReversed('C', on('03-01'));
    expect(linesOf(exported('03-01'))).toEqual([['C reversed', '6000', '-20']]);
  });
  it('a part of the bill is credited, and the credit is reversed before it is exported', () => {
    credited('C', [{ bill: 'F', amount: 20 }], { date: on('02-04') });
    moveTo(on('03-02'));
    billReversed('C', on('03-01'));
    expect(linesOf(exported('03-01'))).toEqual([['C', '6000', '20'], ['C reversed', '6000', '-20']]);
  });
  it('the bill for goods is reversed', () => {
    costOfGoods('5100');
    billReversed('D', on('01-15'));
    closed('01-31');
    const january = exported('01-31');
    expect(linesOf(january)).toEqual([['D reversed', '5100', '-1000']]);
    expect(rows(january.journals)).toEqual([['01-31', '01-31', { [RNB]: '-1000', 5100: '1000' }]]);
  });
});

describe('rule 91, beside the examples', () => {
  beforeEach(() => moveTo(on('01-20')));

  it('an account that was empty when a line was exported stays empty for what takes it back', () => {
    owes('B', 50, { date: on('01-05') });
    exported('01-20');
    done(model.money.saveCategory({ code: 'Delivery', account: '4000' }));
    moveTo(on('02-05'));
    billReversed('B', on('02-05'));
    expect(exported('02-05').lines).toMatchObject([{ bill: 'B reversed', account: null }]);
  });
  it('so does an added cost, which goes by the name of its category then', () => {
    received('R', [['DESK', 10, 100]], { date: on('01-05') });
    billed('F', [{ category: 'Freight', amount: 50 }], { date: on('01-05') });
    exported('01-05');
    done(model.money.saveCategory({ code: 'Freight', account: '6100' }));
    done(addCost('X', ['R'], { bill: { bill: 'F', line: 1 }, date: on('01-06') }));
    expect(closedAndExported('01-10')).toEqual([['01-10', '01-10', { stock: '1050', [RNB]: '-1000', Freight: '-50' }]]);
  });
  it('a document whose export was taken back takes the account of now, and so does its reversal in the same export', () => {
    done(model.money.saveCategory({ code: 'Delivery', account: '4000' }));
    owes('B', 50, { date: on('01-05') });
    exported('01-20');
    done(model.money.takeBackExport('E1'));
    done(model.money.saveCategory({ code: 'Delivery', account: '4100' }));
    moveTo(on('02-05'));
    billReversed('B', on('02-05'));
    expect(exported('02-05').lines.map(({ account }) => account)).toEqual(['4100', '4100']);
  });
  it('the reversal of a payment goes to the account of the payment', () => {
    const bank = (account: string) => done(model.money.saveMoneyAccount({ code: 'BANK', kind: 'bank', currency: 'USD', account }));
    bank('1000');
    paid('P', 50, [], { date: on('01-05') });
    exported('01-20');
    bank('1100');
    moveTo(on('02-05'));
    done(model.money.reversePayment('P', 'P reversed', { date: on('02-05') }));
    paid('Q', 5, [], { date: on('02-05') });
    expect(exported('02-05').payments.map(({ id, bookedOn }) => [id, bookedOn])).toEqual([['P reversed', '1000'], ['Q', '1100']]);
  });
});

it("EX-03-246 the bill's own row", () => {
  moveTo(on('01-20'));
  const taxed = { price: 100, taxRate: taxRate(7.25, true) };
  done(write({ side: 'purchase', kind: 'bill', partner: 'MILL', ...paper('IN', 107.25), lines: [{ category: 'Freight', ...taxed }] }));
  done(write({ id: 'OUT', side: 'sales', kind: 'bill', partner: 'NORTH', lines: [{ category: 'Delivery', ...taxed }] }));
  const own = (day: string) => exported(day).bills.map(({ id, net, tax, total }) => [id, net, tax, total]);
  expect(own('01-20')).toEqual([['IN', '107.25', '0', '107.25'], ['OUT', '100', '7.25', '107.25']]);
  moveTo(on('02-10'));
  billReversed('IN', on('02-10'));
  expect(own('02-10')).toEqual([['IN reversed', '-107.25', '0', '-107.25']]);
});

describe('EX-03-247 an export that stopped', () => {
  const FULL = 'There is no room for files';
  const state = () => model.money.exports().map(({ id, status, stopped }) => [id, status, stopped]);
  beforeEach(() => {
    moveTo(on('02-05'));
    owes('B', 100, { date: on('01-08') });
    received('R', [['DESK', 1, 100]], { date: on('01-08') });
    closed('01-31');
    done(model.money.beginExport('E1', on('01-31')));
    // One that is being made and has not stopped is not taken back.
    expect(model.money.beginToTakeBackExport('E1')).toEqual(refusedBy(90));
    done(model.money.stopExport(FULL));
    expect(state()).toEqual([['E1', 'being made', FULL]]);
    expect(model.money.downloadExport('E1')).toEqual(refusedBy(90));
    expect(model.money.beginExport('E2', on('01-31'), ['accounts'])).toEqual(refusedBy(90));
  });

  it('is given up, and made anew', () => {
    const { bills, journals } = model.money.exported('E1');
    done(model.money.beginToTakeBackExport('E1', ['accounts manager']));
    done(model.money.finishExport());
    expect(state()).toEqual([['E1', 'taken back', null]]);
    done(model.money.makeExport('E2', on('01-31'), ['accounts']));
    expect(model.money.exported('E2')).toMatchObject({ bills, journals });
    expect([bills.map(({ id }) => id), rows(journals)]).toEqual([['B'], [['01-31', '01-31', { stock: '100', [RNB]: '-100' }]]]);
  });
  it('goes on by itself', () => {
    done(model.money.finishExport());
    expect(state()).toEqual([['E1', 'made', null]]);
    done(model.money.downloadExport('E1'));
  });
  it('is not taken back twice when that stops', () => {
    done(model.money.finishExport());
    done(model.money.beginToTakeBackExport('E1'));
    done(model.money.stopExport(FULL));
    expect(model.money.beginToTakeBackExport('E1')).toEqual(refusedBy(90));
    done(model.money.finishExport());
    expect(state()).toEqual([['E1', 'taken back', null]]);
  });
});
