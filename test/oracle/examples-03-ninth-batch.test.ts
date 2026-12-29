import { beforeEach, describe, expect, it } from 'vitest';
import { bought, confirm, holds, model, OK, receive, reopen, setLine, T } from './bench';
import { beginMoney, billed, owes, paper, soldAndDelivered, write } from './money-bench';
import type { BillLine } from './bills';
import type { PermissionSet } from './roles';

// The model against EX-03-251 and 252 of docs/stages/03/examples.md, which came with the ninth batch of additions, on 28 December: the mark *for
// goods sent back*, and what is left to pay in advance on an order. Each number of an example is the example's.

beforeEach(beginMoney);

const ACCOUNTS: PermissionSet[] = ['accounts'];

describe('EX-03-251 the mark on what is not goods', () => {
  const credits = (id: string, amount: number, lines: BillLine[]) => expect(write({ side: 'purchase', kind: 'credit', partner: 'MILL', ...paper(id, amount), lines })).toEqual(OK);
  const marks = (id: string) => model.money.showBill(id).lines.map(({ forGoodsSentBack }) => forGoodsSentBack);
  beforeEach(() => {
    expect(model.saveItem({ code: 'TRANSPORT', unit: 'piece', decimals: 0, kind: 'service' })).toEqual(OK);
    bought('P', [['DESK', 5, { price: 100 }], ['TRANSPORT', 1, { price: 200, warehouse: undefined }]]);
    expect(receive([['P', 1, 5], ['P', 2, 1]])).toEqual(OK);
    expect(write({ side: 'purchase', kind: 'bill', partner: 'MILL', ...paper('B', 700), lines: [{ goods: { order: 'P', line: 1 }, quantity: 5 }, { goods: { order: 'P', line: 2 }, quantity: 1 }] })).toEqual(OK);
  });
  it('only the line of goods keeps it', () => {
    credits('C1', 100, [{ credits: { bill: 'B', line: 1 }, amount: 100, forGoodsSentBack: true }]);
    credits('C2', 40, [{ credits: { bill: 'B', line: 2 }, amount: 40, forGoodsSentBack: true }]);
    credits('C3', 30, [{ category: 'Freight', price: 30, forGoodsSentBack: true }]);
    expect(['C1', 'C2', 'C3'].map(marks)).toEqual([[true], [false], [false]]);
    const { billed: withCredits, creditedForGoods } = model.money.monthOfMoney(T(-30), T()).purchase;
    expect([700 - Number(withCredits), creditedForGoods]).toEqual([170, '100']);
  });

  // Points of rule 72 that the example does not reach.
  it('a line with a quantity cannot have it either', () => {
    expect(model.money.saveBill({ id: 'C', side: 'purchase', kind: 'credit', partner: 'MILL', lines: [{ credits: { bill: 'B', line: 1 }, quantity: 1, forGoodsSentBack: true }] })).toEqual(OK);
    expect(marks('C')).toEqual([false]);
  });
  it('nor can a line of a credit to a customer', () => {
    owes('S', 100);
    expect(model.money.saveBill({ id: 'C', side: 'sales', kind: 'credit', partner: 'NORTH', lines: [{ credits: { bill: 'S', line: 1 }, amount: 10, forGoodsSentBack: true }] })).toEqual(OK);
    expect(marks('C')).toEqual([false]);
    holds([['DESK', 1]]);
    soldAndDelivered('O', [['DESK', 1, { price: 100 }]]);
    const bill = billed('O');
    expect(model.money.saveBill({ id: 'D', side: 'sales', kind: 'credit', partner: 'NORTH', lines: [{ credits: { bill, line: 1 }, amount: 10, forGoodsSentBack: true }] })).toEqual(OK);
    expect(marks('D')).toEqual([false]);
  });
});

describe('EX-03-252 the total of the order, in advance', () => {
  /** An item in metres, and orders of 0.8 roll of so many. */
  const cable = (item: string, holds: string, ...orders: string[]) => {
    expect(model.saveItem({ code: item, unit: 'metre', decimals: 2 })).toEqual(OK);
    expect(model.saveUnit(item, 'roll', holds)).toEqual(OK);
    for (const order of orders) bought(order, [[item, '0.8', { unit: 'roll', price: 1000 }]]);
  };
  const pays = (id: string, amount: number | string, order: string) => {
    expect(model.money.savePayment({ id, kind: 'paid', partner: 'MILL', account: 'BANK', amount, lines: [{ order, amount }] }, ACCOUNTS)).toEqual(OK);
    return model.money.postPayment(id, ACCOUNTS);
  };
  const waits = (left: string, order: string, above: string) => ({ ok: false, rule: 95, says: expect.stringContaining(`${left} are left to pay in advance on ${order}, so the line is above by ${above}`) });
  beforeEach(() => expect(model.money.setApprovalAmounts({ payments: 10_000, bills: null }, ['accounts manager'])).toEqual(OK));

  it('row by row', () => {
    cable('CABLE', '30.455', 'O1', 'O2');
    expect(model.order('O1').lines).toMatchObject([{ ordered: '24.36', amount: '800' }]);
    expect(receive([['O2', 1, '12.18']])).toEqual(OK);
    expect(model.money.open(billed('O2', { number: 'INV', paper: '399.93' }))).toBe('399.93');
    expect(pays('P1', '800.01', 'O1')).toEqual(waits('800', 'O1', '0.01'));
    expect(pays('P2', 800, 'O1')).toEqual(OK);
    expect(pays('P4', '400.01', 'O2')).toEqual(waits('400', 'O2', '0.01'));
    expect(pays('P3', 400, 'O2')).toEqual(OK);
  });
  it('a roll of 30.457 m', () => {
    cable('CABLE', '30.457', 'O');
    expect(model.order('O').lines).toMatchObject([{ ordered: '24.37' }]);
    expect(pays('P', '800.01', 'O')).toEqual(waits('800', 'O', '0.01'));
    expect(pays('Q', 800, 'O')).toEqual(OK);
  });

  // Points of rule 95 that the example does not reach.
  it('one line is rounded once, whatever is to bill and what is open', () => {
    // 10.01 for 2: 1 is to bill and 1 is open. Rounded apart they would be 5.01 each, and 10.02 together.
    bought('O', [['DESK', 2, { price: '5.005' }]]);
    expect(receive([['O', 1, 1]])).toEqual(OK);
    expect(pays('P', '10.02', 'O')).toEqual(waits('10.01', 'O', '0.01'));
    expect(model.closeOrder('O')).toEqual(OK);
    expect(pays('Q', '5.02', 'O')).toEqual(waits('5.01', 'O', '0.01'));
    // A third of 10.00 is rounded down.
    bought('O3', [['DESK', 3, { price: '3.33333' }]]);
    expect(receive([['O3', 1, 1]])).toEqual(OK);
    expect(model.closeOrder('O3')).toEqual(OK);
    expect(pays('R', '3.34', 'O3')).toEqual(waits('3.33', 'O3', '0.01'));
  });
  it('a line set to 0 and one without a price add nothing', () => {
    bought('O', [['DESK', 2, { price: 50 }], ['SCREW', 10, { price: 1 }], ['OIL', 1, { price: null }]]);
    reopen('O');
    expect(setLine('O', 2, { quantity: 0 })).toEqual(OK);
    confirm('O');
    expect(pays('P', '100.01', 'O')).toEqual(waits('100', 'O', '0.01'));
  });
});
