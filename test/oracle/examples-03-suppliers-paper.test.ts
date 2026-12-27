import { beforeEach, describe, expect, it } from 'vitest';
import { bought, model, OK, receive, refusedBy, REPLACED, reopen, sendBack } from './bench';
import { beginMoney, credit, opening, paper, weOwe, write } from './money-bench';
import type { Bill } from './bills';

// The model against EX-03-210, 211 and 213 of docs/stages/03/examples.md, which came with the sixth batch of additions, on 27 December: when a
// supplier's bill waits for somebody (rules 69 to 71). Each number of an example below is the example's.

beforeEach(beginMoney);

const P1 = { order: 'P', line: 1 };
const billOf = (id: string, quantity: number, total: number | string, more: Partial<Bill> = {}) =>
  write({ side: 'purchase', kind: 'bill', partner: 'MILL', ...paper(id, total), id, lines: [{ goods: P1, quantity, price: 11.8 }], ...more });
const accepted = (id: string) => expect([model.money.acceptDifference(id, ['purchasing']), model.money.postBill(id)]).toEqual([OK, OK]);
/** 100 DESK of MILL at 11.80, of which so many came. */
const ordered = (came: number) => {
  bought('P', [['DESK', 100, { price: 11.8 }]]);
  if (came > 0) expect(receive([['P', 1, came]], { id: 'R' })).toEqual(OK);
};
const notHere = () => model.money.billedNotHere(P1);

describe('EX-03-210 billed for what will not come', () => {
  it('the order is closed, and 100 are billed', () => {
    ordered(60);
    expect(model.closeOrder('P')).toEqual(OK);
    expect(billOf('B', 100, 1180)).toEqual(refusedBy(71));
    accepted('B');
    expect([weOwe(), notHere()]).toEqual(['1180', '40']);
  });
  it('60 are billed', () => {
    ordered(60);
    expect(model.closeOrder('P')).toEqual(OK);
    expect([billOf('B', 60, 708), weOwe()]).toEqual([OK, '708']);
  });
  it('the order is not closed, or closed after the bill', () => {
    ordered(60);
    expect(billOf('B', 100, 1180)).toEqual(OK);
    expect(model.closeOrder('P')).toEqual(OK);
    expect([model.money.showBill('B').status, notHere()]).toEqual(['posted', '40']);
  });
});

describe('EX-03-211 billed for what went back', () => {
  it('without a replacement', () => {
    ordered(100);
    expect(sendBack('R', [[1, 2]])).toEqual(OK);
    expect([billOf('B', 98, '1156.4'), weOwe()]).toEqual([OK, '1156.4']);
    expect(billOf('B2', 1, 11.8)).toEqual(refusedBy(71));
  });
  it('with a replacement', () => {
    ordered(100);
    expect(sendBack('R', [[1, 2, REPLACED]])).toEqual(OK);
    expect(billOf('B', 100, 1180)).toEqual(OK);
  });
  it('after the bill', () => {
    ordered(100);
    expect(billOf('B', 100, 1180)).toEqual(OK);
    expect(sendBack('R', [[1, 2]])).toEqual(OK);
    expect([model.money.showBill('B').status, notHere()]).toEqual(['posted', '2']);
  });
  it('more than ordered counts once it is here', () => {
    model.saveItem({ ...model.item('DESK'), mayExceed: 10 });
    ordered(0);
    expect(billOf('B', 105, 1239)).toEqual(refusedBy(71));
    expect(receive([['P', 1, 105]])).toEqual(OK);
    expect(model.money.postBill('B')).toEqual(OK);
  });
});

describe('EX-03-213 a number that is alike', () => {
  const freight = (id: string, number: string, more: Partial<Bill> = {}): Bill =>
    ({ id, side: 'purchase', kind: 'bill', partner: 'MILL', number, paper: 590, lines: [{ line: 1, category: 'Freight', price: 590 }], ...more });
  const save = (bill: Bill) => expect(model.money.saveBill(bill)).toEqual(OK);
  const alike = (id: string) => ({ ok: false, rule: 69, alike: id });
  beforeEach(() => expect(write(freight('B1', 'FR-9001'))).toEqual(OK));

  it('is refused until somebody says that it is another paper', () => {
    expect(write(freight('B2', 'FR9001'))).toMatchObject({ ...alike('B1'), says: expect.stringMatching(/FR-9001 of \d{4}-\d\d-\d\d already, 590/) });
    save(freight('B2', 'FR/9001', { anotherPaper: true }));
    expect(model.money.showBill('B2').anotherPaper).toBe(false);
    expect(model.money.postBill('B2')).toMatchObject(alike('B1'));
    save(freight('B2', 'FR/9001', { anotherPaper: true }));
    expect(model.money.postBill('B2')).toEqual(OK);
  });
  it('another number, another supplier and a credit are not compared', () => {
    expect(write(freight('B3', 'FR-9010'))).toEqual(OK);
    expect(write(freight('B4', 'FR 9001', { partner: 'PAINTCO' }))).toEqual(OK);
    expect(write(freight('C', 'FR9001', { kind: 'credit' }))).toEqual(OK);
  });
  it('one that was reversed does not count', () => {
    expect(model.money.reverseBill('B1', 'R')).toEqual(OK);
    expect(write(freight('B2', 'FR9001'))).toEqual(OK);
  });
  it('the same number stays refused', () => {
    for (const anotherPaper of [undefined, true]) save(freight('B2', 'FR-9001', { anotherPaper }));
    expect(model.money.showBill('B2').anotherPaper).toBe(true);
    expect(model.money.postBill('B2')).toEqual(refusedBy(69));
    expect(model.money.postBill('B2')).not.toHaveProperty('alike');
  });

  // Points of rule 69 that no example reaches.
  it('rule 69: the tick stays with a save that says nothing of it, and goes with another supplier or a number that is entered later', () => {
    const ticked = () => model.money.showBill('B2').anotherPaper;
    save(freight('B2', 'FR9001', { anotherPaper: true }));
    expect(ticked()).toBe(false);
    save(freight('B2', ' fr9001', { anotherPaper: true }));
    save(freight('B2', 'FR9001', { paper: 591 }));
    expect(ticked()).toBe(true);
    save(freight('B2', 'FR9001', { partner: 'PAINTCO', anotherPaper: true }));
    expect(ticked()).toBe(false);
    save(freight('B3', 'x', { number: undefined }));
    save(freight('B3', 'x', { number: undefined, anotherPaper: true }));
    expect(model.money.showBill('B3').anotherPaper).toBe(true);
    save(freight('B3', 'FR9001', { anotherPaper: true }));
    expect(model.money.showBill('B3').anotherPaper).toBe(false);
  });
  it('rule 69: zeros in front count, O is not 0, letters of any script count, and a number of signs alone is alike to none', () => {
    for (const [index, number] of ['FR-09001', 'FR-9OO1', '发票-1', '发货-1', '--', '/'].entries()) expect(write(freight(`N${index}`, number)), number).toEqual(OK);
    expect(write(freight('N', '发票 1'))).toMatchObject(alike('N2'));
  });
  it('rule 69: of several the one posted last is named', () => {
    for (const [id, number] of [['B2', 'FR 9001'], ['B3', 'FR9001']]) {
      save(freight(id, number));
      save(freight(id, number, { anotherPaper: true }));
      expect(model.money.postBill(id)).toEqual(OK);
    }
    expect(write(freight('B4', 'F-R-9001'))).toMatchObject(alike('B3'));
  });
  it('rules 60 and 69: what was brought over is compared too, above zero with the bills and below with the credits', () => {
    expect(opening('O1', 100, { side: 'purchase', number: 'FR.9001' })).toMatchObject(alike('B1'));
    expect(opening('O2', -100, { side: 'purchase', number: 'FR.9001' })).toEqual(OK);
    expect(write(freight('C', 'FR9001', { kind: 'credit' }))).toMatchObject(alike('O2'));
  });
});

it('rule 71: an order that is closed and opened again asks for nobody once it is confirmed', () => {
  ordered(60);
  expect(model.closeOrder('P')).toEqual(OK);
  expect(billOf('B', 100, 1180)).toEqual(refusedBy(71));
  reopen('P');
  expect(model.confirm('P')).toEqual(OK);
  expect(model.money.postBill('B')).toEqual(OK);
  expect(credit('B', { quantity: 40 }, { paper: 472 })).toEqual(OK);
});
