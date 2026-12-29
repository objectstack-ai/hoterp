import { beforeEach, describe, expect, it } from 'vitest';
import {
  batch, begin, bought, buy, change, confirm, countOf, deliver, draftDocument, draftOf, free, holds, issue, ITEMS, level, line, model,
  move, OK, onHand, orderLines, receive, refusedBy, reopen, REPLACED, reserved, rows, runsLow, SCREW_IN_MAIN, sell, sendBack, setLine,
  sold, T, takeBack, type Goods,
} from './bench';
import { booksOf, broken, takenFromReserved, type Books } from './holds';
import type { Answer } from './model';
import type { PermissionSet } from './roles';

// Points of the rules in docs/stages/02/design.md that no worked example reaches. The numbers are worked out by hand.

beforeEach(begin);

const FOR = (order: string, number = 1) => ({ for: { order, line: number } });
const unpriced = { price: undefined };
const all = (...ids: string[]) => ids.flatMap((order) => model.order(order).lines.map((one) => ({ order, line: one.line })));

describe('order lines', () => {
  it('rule 26: a service follows rules 1 and 2', () => {
    model.saveUnit('ASSEMBLY', 'day', '7.333');
    sold('A', [['ASSEMBLY', 1, { unit: 'day' }]]);
    expect(line('A').ordered).toBe('7.33');
    sell('B', [['ASSEMBLY', '1.005']]);
    expect(model.confirm('B')).toEqual(refusedBy(2));
  });

  it('rule 26: a line in another unit takes what that unit holds at the next Confirm, and then keeps that', () => {
    sold('A', [['SCREW', 400]]);
    reopen('A');
    setLine('A', 1, { quantity: 2, unit: 'box', price: 1 });
    expect(line('A').ordered).toBe('400');
    model.saveUnit('SCREW', 'box', 250);
    confirm('A');
    expect(line('A').ordered).toBe('500');
    model.saveUnit('SCREW', 'box', 300);
    reopen('A');
    setLine('A', 1, { quantity: 3 });
    confirm('A');
    expect(line('A').ordered).toBe('750');
  });

  it('rule 26: a unit that the item does not have is refused when it is entered, on every document', () => {
    bought('P', [['SCREW', 10]]);
    sold('A', [['SCREW', 10]]);
    receive([['P', 1, 10]], { id: 'R' });
    const unit = 'crate';
    const goods = orderLines([['SCREW', 1, { unit }]]);
    expect(model.saveOrder({ id: 'B', kind: 'sales', partner: 'NORTH', lines: goods })).toEqual(refusedBy(2));
    expect(model.saveOrder({ id: 'Q', kind: 'purchase', partner: 'MILL', lines: goods })).toEqual(refusedBy(2));
    for (const [kind, partner, order] of [['delivery', 'NORTH', 'A'], ['receipt', 'MILL', 'P']] as const) {
      expect(model.saveDocument({ id: 'D', kind, partner, warehouse: 'MAIN', lines: [{ order, orderLine: 1, quantity: 1, unit }] })).toEqual(refusedBy(2));
    }
    expect(model.saveReturn({ id: 'D', of: 'R', lines: [{ returns: 1, quantity: 1, unit }] })).toEqual(refusedBy(2));
    expect([model.orders(), model.documents()]).toEqual([['P', 'A'], ['R']]);
  });

  it('rule 26: a unit that the item has lost since stays, and is refused unless the line keeps what it held', () => {
    holds([['SCREW', 1000]]);
    sold('A', [['SCREW', 2, { unit: 'box' }]]);
    sell('B', [['SCREW', 1, { unit: 'box' }]]);
    draftDocument('delivery', [['A', 1, 1, { unit: 'box' }]], { id: 'D' });
    model.deleteUnit('SCREW', 'box');
    expect(setLine('B', 1, { quantity: 2 })).toEqual(OK);
    expect(model.confirm('B')).toEqual(refusedBy(2));
    expect(model.postDocument('D')).toEqual(refusedBy(2));
    // A was confirmed with 200 in a box and goes on with them, until it is saved in another unit.
    reopen('A');
    expect(setLine('A', 1, { quantity: 3 })).toEqual(OK);
    confirm('A');
    expect(line('A').ordered).toBe('600');
    reopen('A');
    expect(setLine('A', 1, { quantity: 600, unit: 'piece', price: 1 })).toEqual(OK);
    expect(setLine('A', 1, { quantity: 3, unit: 'box' })).toEqual(refusedBy(2));
  });

  it('rule 26: a draft receipt, delivery or return keeps a unit that the item has lost, and posting refuses it', () => {
    const unit = 'box';
    holds([['SCREW', 1000]]);
    bought('P', [['SCREW', 400]]);
    sold('A', [['SCREW', 400]]);
    receive([['P', 1, 400]], { id: 'R' });
    const save = {
      receipt: (quantity: number, line?: number) =>
        model.saveDocument({ id: 'receipt', kind: 'receipt', partner: 'MILL', warehouse: 'MAIN', lines: [{ line, order: 'P', orderLine: 1, quantity, unit }] }),
      delivery: (quantity: number, line?: number) =>
        model.saveDocument({ id: 'delivery', kind: 'delivery', partner: 'NORTH', warehouse: 'MAIN', lines: [{ line, order: 'A', orderLine: 1, quantity, unit }] }),
      return: (quantity: number, line?: number) => model.saveReturn({ id: 'return', of: 'R', lines: [{ line, returns: 1, quantity, unit }] }),
    };
    for (const one of Object.values(save)) expect(one(1)).toEqual(OK);
    model.deleteUnit('SCREW', 'box');
    for (const [id, one] of Object.entries(save)) {
      expect(one(2, 1)).toEqual(OK);
      expect(model.postDocument(id)).toEqual(refusedBy(2));
      expect(one(2)).toEqual(refusedBy(2));
    }
  });

  it('rule 30: Copy brings along a unit that the item has lost, and Confirm refuses it', () => {
    sold('A', [['SCREW', 2, { unit: 'box' }]]);
    model.deleteUnit('SCREW', 'box');
    expect(model.copyOrder('A', 'B')).toEqual(OK);
    expect(line('B')).toMatchObject({ quantity: '2', unit: 'box' });
    expect(model.confirm('B')).toEqual(refusedBy(2));
  });

  it.each([
    [{ price: '1.000001' }, 27], [{ price: '-0.01' }, 27], [{ discount: '100.01' }, 27], [{ discount: '-1' }, 27], [{ discount: '2.555' }, 27],
    [{ discount: '1.000001' }, 27], [{ quantity: '-1' }, 1], [{ quantity: '1.000001' }, 1],
  ])('rules 1 and 27: %o is refused', (patch, rule) => {
    expect(model.saveOrder({ id: 'A', kind: 'sales', partner: 'NORTH', lines: orderLines([['DESK', 1, patch]]) })).toEqual(refusedBy(rule));
    expect(model.orders()).toEqual([]);
  });

  it('rule 27: every line is rounded by itself, and all of it can be taken off', () => {
    // 3 × 0.005 = 0.015 → 0.02, and 0.01 for each when they stand alone: 0.03.
    sell('A', [['DESK', 3, { price: '0.005' }]]);
    sell('B', [['DESK', 1, { price: '0.005' }], ['DESK', 1, { price: '0.005' }], ['DESK', 1, { price: '0.005' }], ['DESK', 5, { price: 9, discount: 100 }]]);
    expect([model.order('A').total, model.order('B').total]).toEqual(['0.02', '0.03']);
  });

  const price = (item: string, unit: string, amount: string, more: { customer?: string; from?: string; currency?: string } = {}) =>
    expect(model.addSalesPrice({ item, unit, currency: 'USD', from: T(-30), price: amount, ...more })).toEqual(OK);

  it("rule 28: the customer's price for the base unit comes before everybody's for the line's unit", () => {
    price('SCREW', 'box', '9');
    price('SCREW', 'piece', '0.04', { customer: 'NORTH' });
    price('SCREW', 'piece', '0.05');
    sell('N', [['SCREW', 1, { unit: 'box', ...unpriced }]]);
    expect(line('N').price).toBe('8');
    price('SCREW', 'box', '7.5', { customer: 'NORTH' });
    sell('N2', [['SCREW', 1, { unit: 'box', ...unpriced }]]);
    expect(line('N2').price).toBe('7.5');
  });

  it('rule 28: a price stays with another quantity, date or customer, and goes with another unit', () => {
    price('SCREW', 'piece', '0.05');
    price('SCREW', 'piece', '0.06', { customer: 'SOUTH' });
    sell('A', [['SCREW', 10, unpriced]]);
    model.saveOrder({ id: 'A', kind: 'sales', partner: 'SOUTH', date: T(-40), lines: orderLines([['SCREW', 20, { line: 1, ...unpriced }]]) });
    expect(line('A').price).toBe('0.05');
    model.saveOrder({ id: 'A', kind: 'sales', partner: 'SOUTH', date: T(), lines: orderLines([['SCREW', 20, { line: 1, unit: 'box', ...unpriced }]]) });
    expect(line('A').price).toBe('12');
    // Nothing is found: the price is empty and not the old one.
    setLine('A', 1, { item: 'DESK', unit: 'piece', price: undefined });
    expect(line('A').price).toBe(null);
  });

  it('rule 28: zero is a price', () => {
    sell('A', [['DESK', 1, { price: 0 }]]);
    expect(model.confirm('A')).toEqual(OK);
    expect(line('A').amount).toBe('0');
  });

  it('rule 28: no price in the base unit counts for a unit that the item has lost since', () => {
    model.saveUnit('DESK', 'crate', 4);
    buy('P', [['DESK', 1, { ...unpriced, unit: 'crate' }]]);
    model.saveSupplierItem({ item: 'DESK', supplier: 'MILL', unit: 'piece', currency: 'USD', price: 7 });
    model.deleteUnit('DESK', 'crate');
    expect(setLine('P', 1, { quantity: 2 })).toEqual(OK);
    expect(line('P').price).toBeNull();
  });

  it("rule 28: where a customer's price for the base unit cannot be converted, everybody's for the line's unit counts", () => {
    model.saveUnit('DESK', 'crate', 4);
    sell('A', [['DESK', 1, { ...unpriced, unit: 'crate' }]]);
    const price = { item: 'DESK', currency: 'USD', from: T() };
    model.addSalesPrice({ ...price, unit: 'piece', customer: 'NORTH', price: 7 });
    model.addSalesPrice({ ...price, unit: 'crate', price: 25 });
    model.deleteUnit('DESK', 'crate');
    expect(setLine('A', 1, { quantity: 2 })).toEqual(OK);
    expect(line('A').price).toBe('25');
  });

  it('rules 27 and 28: prices are not below zero, and may be zero', () => {
    const price = { item: 'DESK', unit: 'piece', currency: 'USD', from: T() };
    expect(model.addSalesPrice({ ...price, price: '-0.01' })).toEqual(refusedBy(27));
    expect(model.addSalesPrice({ ...price, price: 0 })).toEqual(OK);
    const offer = { item: 'DESK', supplier: 'MILL', unit: 'piece', currency: 'USD' };
    expect(model.saveSupplierItem({ ...offer, price: '-0.01' })).toEqual(refusedBy(27));
    expect(model.saveSupplierItem({ ...offer, price: 0 })).toEqual(OK);
    expect(model.saveSupplierItem(offer)).toEqual(OK);
  });

  it('rule 28: a price that is emptied is looked for again, and only then', () => {
    buy('P', [['DESK', 1, { price: 5 }], ['SCREW', 1, unpriced]]);
    model.saveSupplierItem({ item: 'DESK', supplier: 'MILL', unit: 'piece', currency: 'USD', price: 9 });
    model.saveSupplierItem({ item: 'SCREW', supplier: 'MILL', unit: 'piece', currency: 'USD', price: 2 });
    expect(change('P', (lines) => lines)).toEqual(OK);
    expect([line('P', 1).price, line('P', 2).price]).toEqual(['5', null]);
    expect(setLine('P', 1, { price: null })).toEqual(OK);
    expect(line('P', 1).price).toBe('9');
    model.addSalesPrice({ item: 'DESK', unit: 'piece', currency: 'USD', from: T(), price: 7 });
    sell('A', [['DESK', 1, { price: null }]]);
    expect(line('A').price).toBe('7');
  });

  it("rule 28: a supplier's price counts in the order's currency, for the line's unit or the base unit", () => {
    model.saveSupplierItem({ item: 'SCREW', supplier: 'MILL', unit: 'box', currency: 'USD', price: 8 });
    buy('P', [['SCREW', 1, { unit: 'box', ...unpriced }], ['SCREW', 10, unpriced]]);
    expect([line('P', 1).price, line('P', 2).price]).toEqual(['8', null]);
    buy('Q', [['SCREW', 1, { unit: 'box', ...unpriced }]], { currency: 'EUR' });
    expect(line('Q').price).toBe(null);
  });

  it("an order's currency is the partner's, and stays once it has lines", () => {
    model.saveCustomer({ code: 'EAST', currency: 'EUR' });
    sell('A', [], { partner: 'EAST' });
    expect(model.order('A').currency).toBe('EUR');
    sell('A', [['DESK', 1]], { partner: 'EAST', currency: 'JPY' });
    expect(model.saveOrder({ id: 'A', kind: 'sales', partner: 'EAST', currency: 'EUR', lines: [] })).toEqual(refusedBy('document'));
  });

  it('what is left out when a draft is saved again stays', () => {
    model.saveCustomer({ code: 'EAST', currency: 'EUR', address: 'Dock 1' });
    sell('A', [], { partner: 'EAST', currency: 'JPY', address: 'Dock 9', date: T(-2), reserve: 'by hand' });
    sell('A', [['DESK', 1]], { partner: 'EAST' });
    expect(model.order('A')).toMatchObject({ currency: 'JPY', address: 'Dock 9', date: T(-2), reserve: 'by hand' });
    sell('B', [], { partner: 'EAST' });
    expect(model.order('B')).toMatchObject({ currency: 'EUR', address: 'Dock 1', date: T(), reserve: 'when confirmed' });
  });
});

describe('Confirm', () => {
  it('rule 29: an order needs a line, an active warehouse, and dates from the order date on', () => {
    sell('A', []);
    expect(model.confirm('A')).toEqual(refusedBy(29));
    sell('B', [['DESK', 1, { warehouse: 'SHOP' }]]);
    model.saveWarehouse('SHOP', false);
    expect(model.confirm('B')).toEqual(refusedBy(29));
    sell('C', [['DESK', 1, { wanted: T(-1) }]]);
    expect(model.confirm('C')).toEqual(refusedBy(29));
    sell('D', [['DESK', 1, { due: T(-5) }]], { date: T(-5) });
    expect(model.confirm('D')).toEqual(OK);
  });

  it('rule 29: the closing date does not concern orders', () => {
    model.close(T());
    sold('A', [['DESK', 1]], { date: T(-3) });
  });

  it('rule 29: confirmed again, only new lines are checked for what is inactive', () => {
    sold('A', [['DESK', 1]]);
    reopen('A');
    model.saveCustomer({ code: 'NORTH', active: false });
    model.saveItem({ ...ITEMS.DESK, active: false });
    confirm('A');
    reopen('A');
    change('A', (lines) => [...lines, ...orderLines([['DESK', 1]])]);
    expect(model.confirm('A')).toEqual(refusedBy(29));
  });

  it('rule 29: a line for another item is refused on every Confirm', () => {
    sell('A', [['DESK', 1]]);
    bought('P', [['DESK', 1, FOR('A')]]);
    setLine('A', 1, { item: 'SCREW' });
    reopen('P');
    expect(model.confirm('P')).toEqual(refusedBy(29));
    setLine('P', 1, { for: undefined });
    expect(model.confirm('P')).toEqual(OK);
  });

  it('a confirmed order is confirmed once, and a refused Confirm changes nothing', () => {
    holds([['DESK', 5]]);
    sold('A', [['DESK', 3]]);
    expect(model.confirm('A')).toEqual(refusedBy(30));
    reopen('A');
    setLine('A', 1, { quantity: 9 });
    change('A', (lines) => [...lines, ...orderLines([['DESK', 0]])]);
    const before = model.order('A');
    expect(model.confirm('A')).toEqual(refusedBy(26));
    expect(model.order('A')).toEqual(before);
    expect(before).toMatchObject({ status: 'draft', revision: 1, lines: [{ ordered: '3', reserved: '3' }, { ordered: '0' }] });
  });
});

describe('changing, closing and cancelling', () => {
  it('rule 30: a confirmed order is not edited, and only its dates change', () => {
    sold('A', [['DESK', 1], ['SCREW', 1]]);
    expect(setLine('A', 1, { quantity: 2 })).toEqual(refusedBy(30));
    expect(model.changeDates('A', [2], T(4))).toEqual(OK);
    expect(model.order('A').lines.map(({ due }) => due)).toEqual([null, T(4)]);
    reopen('A');
    expect(model.changeDates('A', [2], T(5))).toEqual(refusedBy(30));
    expect(model.reopen('A')).toEqual(refusedBy(30));
  });

  it('rule 30: a copy keeps prices, address and the way of reserving, and no dates and links', () => {
    sold('S', [['DESK', 1]]);
    model.release('S');
    model.cancel('S');
    expect(model.copyOrder('S', 'S2')).toEqual(OK);
    expect(model.order('S2')).toMatchObject({ status: 'draft', revision: 0, reserve: 'by hand' });
    buy('P', [['DESK', 3, { price: '7.5', discount: 10, due: T(3), ...FOR('S') }]], { date: T(-2), partner: 'PAINTCO', currency: 'EUR' });
    model.copyOrder('P', 'P2');
    expect(model.order('P2')).toMatchObject({
      partner: 'PAINTCO', currency: 'EUR', date: T(), total: '20.25', lines: [{ price: '7.5', discount: '10', due: null, for: null, confirmed: false }],
    });
  });

  it('rule 30: a line without a price can be copied', () => {
    buy('P', [['DESK', 1, unpriced]]);
    expect(model.copyOrder('P', 'Q')).toEqual(OK);
    expect(line('Q').price).toBeNull();
  });

  it('rule 31: customer and currency stay on a reopened order', () => {
    sold('A', [['DESK', 1]]);
    reopen('A');
    const lines = orderLines([['DESK', 1, { line: 1 }]]);
    expect(model.saveOrder({ id: 'A', kind: 'sales', partner: 'SOUTH', lines })).toEqual(refusedBy(31));
    expect(setLine('A', 1, { warehouse: 'SHOP' })).toEqual(refusedBy(31));
    for (const own of [lines, []]) expect(model.saveOrder({ id: 'A', kind: 'sales', partner: 'NORTH', currency: 'EUR', lines: own })).toEqual(refusedBy(31));
    // Of a line that has not been confirmed both may change.
    change('A', (own) => [...own, ...orderLines([['DESK', 1]])]);
    expect(setLine('A', 2, { warehouse: 'SHOP', item: 'SCREW' })).toEqual(OK);
  });

  it('rule 31: the currency stays once the order was confirmed, also when all its lines are deleted', () => {
    sold('A', [['DESK', 1]]);
    reopen('A');
    const save = (currency?: string) => model.saveOrder({ id: 'A', kind: 'sales', partner: 'NORTH', currency, lines: [] });
    expect(save()).toEqual(OK);
    expect(save('EUR')).toEqual(refusedBy(31));
    expect(model.order('A').currency).toBe('USD');
  });

  it('rule 31: a deleted line gives its reservation back, and who was for it stays without the link', () => {
    holds([['DESK', 5]]);
    sold('A', [['DESK', 2], ['DESK', 3]]);
    bought('P', [['DESK', 2, FOR('A', 1)], ['DESK', 3, FOR('A', 2)]]);
    reopen('A');
    expect(change('A', (lines) => lines.slice(1))).toEqual(OK);
    expect(free()).toBe('2');
    expect(model.order('P').lines.map((one) => one.for)).toEqual([null, { order: 'A', line: 2 }]);
    expect(model.order('P').status).toBe('confirmed');
  });

  it('rule 31: a deleted line does not touch who is for a line of another order with the same number', () => {
    sold('A', [['DESK', 1], ['DESK', 2]]);
    sold('B', [['DESK', 1], ['DESK', 2]]);
    buy('P', [['DESK', 2, FOR('A', 2)], ['DESK', 2, FOR('B', 2)]]);
    reopen('A');
    expect(change('A', ([first]) => [first])).toEqual(OK);
    expect(model.order('P').lines.map((one) => one.for)).toEqual([null, { order: 'B', line: 2 }]);
  });

  it('rule 31: Confirm refuses a lower quantity only, not what was delivered while the percentage was higher', () => {
    model.saveItem({ ...ITEMS.DESK, mayBeDeliveredAbove: 20 });
    sold('A', [['DESK', 10]]);
    holds([['DESK', 12]]);
    expect(deliver([['A', 1, 12]])).toEqual(OK);
    model.saveItem({ ...ITEMS.DESK, mayBeDeliveredAbove: 0 });
    reopen('A');
    confirm('A');
    reopen('A');
    setLine('A', 1, { quantity: 9 });
    expect(model.confirm('A')).toEqual(refusedBy(31));
    setLine('A', 1, { quantity: 11 });
    confirm('A');
  });

  it('rule 31: a line that a draft names is not deleted, until the draft is', () => {
    holds([['DESK', 5]]);
    sold('A', [['DESK', 2], ['DESK', 3]]);
    draftDocument('delivery', [['A', 1, 1]], { id: 'D' });
    reopen('A');
    expect(change('A', (lines) => lines.slice(1))).toEqual(refusedBy(31));
    expect(model.deleteDocument('D')).toEqual(OK);
    expect(change('A', (lines) => lines.slice(1))).toEqual(OK);
  });

  it('only a draft that was never confirmed is deleted', () => {
    sell('A', [['DESK', 1]]);
    buy('P', [['DESK', 1, FOR('A')]]);
    expect(model.deleteOrder('A')).toEqual(OK);
    expect(line('P').for).toBe(null);
    confirm('P');
    reopen('P');
    expect(model.deleteOrder('P')).toEqual(refusedBy(30));
  });

  it('a cancelled draft is not deleted', () => {
    sell('A', [['DESK', 1]]);
    expect(model.cancel('A')).toEqual(OK);
    expect(model.deleteOrder('A')).toEqual(refusedBy(30));
  });

  it('rule 32: what may be closed and cancelled', () => {
    sell('A', [['DESK', 1]]);
    expect(model.closeOrder('A')).toEqual(refusedBy(32));
    expect(model.cancel('A')).toEqual(OK);
    sold('B', [['DESK', 1]]);
    model.closeOrder('B');
    expect(model.cancel('B')).toEqual(refusedBy(32));
    reopen('B');
    expect(model.cancel('B')).toEqual(OK);
    expect(model.closeOrder('B')).toEqual(refusedBy(32));
  });

  it('rule 32: an order of which everything came back is not cancelled', () => {
    holds([['DESK', 5]]);
    sold('A', [['DESK', 5]]);
    deliver([['A', 1, 5]], { id: 'D' });
    sendBack('D', [[1, 5]]);
    expect(model.cancel('A')).toEqual(refusedBy(32));
  });

  it('rule 32: changes not yet confirmed stay on the lines when the order is closed', () => {
    sold('A', [['DESK', 5]]);
    reopen('A');
    setLine('A', 1, { quantity: 8 });
    model.closeOrder('A');
    reopen('A');
    expect(line('A')).toMatchObject({ quantity: '8', ordered: '5', open: '5' });
    confirm('A');
    expect(line('A').ordered).toBe('8');
  });
});

describe('receiving and delivering', () => {
  it("rule 33: stage 1's rules hold for a delivery", () => {
    batch('L1');
    holds([['DESK', 9], ['GLUE', 9, 'L1']], { date: T(-5) });
    sold('A', [['DESK', 5], ['GLUE', 5]], { date: T(-5) });
    expect(deliver([['A', 1, 0]])).toEqual(refusedBy(1));
    expect(deliver([['A', 1, '0.5']])).toEqual(refusedBy(2));
    expect(deliver([['A', 2, 1]])).toEqual(refusedBy(15));
    expect(deliver([['A', 1, 1]], { date: T(1) })).toEqual(refusedBy(12));
    model.close(T(-3));
    expect(deliver([['A', 1, 1]], { date: T(-3) })).toEqual(refusedBy(13));
    expect(deliver([['A', 1, 1]], { warehouse: undefined })).toEqual(refusedBy('document'));
    model.saveDocument({ id: 'D', kind: 'delivery', partner: 'NORTH', warehouse: 'MAIN', lines: [] });
    expect(model.postDocument('D')).toEqual(refusedBy(10));
    expect(deliver([['A', 1, 1]], { id: 'E' })).toEqual(OK);
    expect(model.postDocument('E')).toEqual(refusedBy(8));
    expect(model.ledger().at(-1)).toMatchObject({ document: 'E', reason: 'sale', quantity: '-1' });
  });

  it('rules 8 and 11: a posted document is not written again, and an inactive warehouse gives and takes nothing', () => {
    holds([['DESK', 5]]);
    move('transfer', [['DESK', 2]]);
    sold('A', [['DESK', 5]]);
    const id = draftDocument('delivery', [['A', 1, 1]]);
    expect(model.postDocument(id)).toEqual(OK);
    expect(model.saveDocument({ id, kind: 'delivery', partner: 'NORTH', warehouse: 'MAIN', lines: [{ order: 'A', orderLine: 1, quantity: 2 }] })).toEqual(refusedBy(8));
    expect(model.deleteDocument(id)).toEqual(refusedBy(8));
    expect(model.fillDelivery(id)).toEqual(refusedBy(8));
    model.saveWarehouse('YARD', false);
    expect(deliver([['A', 1, 1]], { warehouse: 'YARD' })).toEqual(refusedBy(11));
  });

  it('rules 33 and 39: the reasons in the ledger', () => {
    bought('P', [['DESK', 5]]);
    sold('A', [['DESK', 5]]);
    receive([['P', 1, 5]], { id: 'R' });
    deliver([['A', 1, 2]], { id: 'D' });
    expect(sendBack('R', [[1, 1]])).toEqual(OK);
    expect(sendBack('D', [[1, 1]])).toEqual(OK);
    expect(model.ledger().map(({ quantity, reason }) => [quantity, reason])).toEqual([
      ['5', 'purchase'], ['-2', 'sale'], ['-1', 'returned to supplier'], ['1', 'returned by customer'],
    ]);
  });

  it('rule 33: a unit counts with what it holds at posting', () => {
    bought('P', [['SCREW', 1000]]);
    draftDocument('receipt', [['P', 1, 2, { unit: 'box' }]], { id: 'R' });
    model.saveUnit('SCREW', 'box', 250);
    expect(model.postDocument('R')).toEqual(OK);
    expect(line('P').delivered).toBe('500');
    model.saveUnit('SCREW', 'box', 100);
    expect(line('P').delivered).toBe('500');
  });

  it('rule 33: the closing date holds for services too', () => {
    sold('A', [['ASSEMBLY', 1]], { date: T(-3) });
    model.close(T(-1));
    expect(deliver([['A', 1, 1]], { warehouse: undefined, date: T(-1) })).toEqual(refusedBy(13));
    expect(deliver([['A', 1, 1]], { warehouse: undefined, id: 'D' })).toEqual(OK);
    expect(takeBack('D')).toEqual(OK);
    expect(rows()).toEqual([]);
    expect(line('A').open).toBe('1');
  });

  it('rule 34: a draft for a line that has become another item is refused', () => {
    holds([['DESK', 5], ['SCREW', 5]]);
    sell('A', [['DESK', 1]]);
    draftDocument('delivery', [['A', 1, 1]], { id: 'D' });
    expect(model.postDocument('D')).toEqual(refusedBy(34));
    setLine('A', 1, { item: 'SCREW', price: 1 });
    confirm('A');
    expect(model.postDocument('D')).toEqual(refusedBy(34));
  });

  it('rule 35: services too, and what is to be replaced may come once more', () => {
    sold('A', [['ASSEMBLY', 2]]);
    expect(deliver([['A', 1, '2.01']], { warehouse: undefined })).toEqual(refusedBy(35));
    bought('P', [['DESK', 10]]);
    receive([['P', 1, 10]], { id: 'R' });
    sendBack('R', [[1, 3, REPLACED], [1, 2]]);
    expect(line('P')).toMatchObject({ returned: '5', toBeReplaced: '3', open: '3' });
    expect(receive([['P', 1, 4]])).toEqual(refusedBy(35));
    expect(receive([['P', 1, 3]])).toEqual(OK);
  });

  it('rule 35: a percentage of the item, with decimals', () => {
    expect(model.saveItem({ ...ITEMS.OIL, mayExceed: '100.01' })).toEqual(refusedBy(35));
    expect(model.saveItem({ ...ITEMS.OIL, mayExceed: '1.005' })).toEqual(refusedBy(35));
    expect(model.saveItem({ ...ITEMS.OIL, mayExceed: '1.000001' })).toEqual(refusedBy(35));
    expect(model.saveItem({ ...ITEMS.OIL, mayExceed: 100 })).toEqual(OK);
    for (const mayBeDeliveredAbove of [-1, '100.01', '1.005']) expect(model.saveItem({ ...ITEMS.OIL, mayBeDeliveredAbove })).toEqual(refusedBy(35));
    model.saveItem({ ...ITEMS.OIL, mayExceed: '0.25' });
    bought('P', [['OIL', '10.001']]);
    // 10.0260025, rounded down.
    expect(receive([['P', 1, '10.027']])).toEqual(refusedBy(35));
    expect(receive([['P', 1, '10.026']])).toEqual(OK);
  });
});

describe('Deliver and Receive', () => {
  it('rule 36: a draft for each warehouse, less what other drafts hold, services on the first', () => {
    holds([['DESK', 9], ['SCREW', 9]]);
    holds([['DESK', 9]], { to: 'SHOP' });
    sold('A', [['ASSEMBLY', 1], ['DESK', 5, { warehouse: 'SHOP' }], ['DESK', 6], ['SCREW', 2]]);
    draftDocument('delivery', [['A', 3, 4]], { id: 'X' });
    expect(model.deliver('A', 'D')).toMatchObject({ made: ['D-1', 'D-2'] });
    const drafts = ['D-1', 'D-2'].map(draftOf).sort((a, b) => (a.warehouse! < b.warehouse! ? -1 : 1));
    expect(drafts).toEqual([
      { partner: 'NORTH', warehouse: 'MAIN', lines: [['A', 1, '1', 'hour'], ['A', 3, '2', 'piece'], ['A', 4, '2', 'piece']] },
      { partner: 'NORTH', warehouse: 'SHOP', lines: [['A', 2, '5', 'piece']] },
    ]);
  });

  it('rule 36: only drafts of the same kind for the same line hold something', () => {
    holds([['DESK', 20]]);
    sold('A', [['DESK', 5]]);
    sold('B', [['DESK', 5], ['DESK', 3]]);
    deliver([['B', 2, 3]], { id: 'D' });
    draftDocument('delivery', [['A', 1, 5]]);
    model.saveReturn({ id: 'BACK', of: 'D', lines: [{ returns: 1, quantity: 1 }] });
    sendBack('D', [[1, 2, REPLACED]]);
    expect(model.deliver('B', 'X')).toEqual({ ok: true, made: ['X-1'] });
    expect(draftOf('X-1').lines).toEqual([['B', 1, '5', 'piece'], ['B', 2, '2', 'piece']]);
  });

  it('rule 36: what a draft holds of a reservation is not taken from the free stock', () => {
    holds([['DESK', 8]]);
    sold('A', [['DESK', 5]]);
    reopen('A');
    setLine('A', 1, { quantity: 10 });
    model.release('A');
    confirm('A');
    expect(countOf('DESK', 5)).toEqual(OK);
    expect(model.reserve('A')).toEqual(OK);
    holds([['DESK', 3]]);
    draftDocument('delivery', [['A', 1, 4]]);
    sold('B', [['DESK', 5]], { reserve: 'by hand' });
    // A has 5 reserved of which the draft holds 4: 1 of its own and the 3 free ones can leave. Nothing is left for B.
    expect(model.deliver(all('A', 'B'), 'X')).toMatchObject({ made: ['X-1'] });
    expect(draftOf('X-1').lines).toEqual([['A', 1, '4', 'piece']]);
  });

  it('rule 36: the lines of one order share by line number, whichever is ticked first', () => {
    holds([['DESK', 5]]);
    sold('A', [['DESK', 4], ['DESK', 4]], { reserve: 'by hand' });
    model.deliver(all('A').reverse(), 'X');
    expect(draftOf('X-1').lines).toEqual([['A', 1, '4', 'piece'], ['A', 2, '1', 'piece']]);
  });

  it('rule 36: services that a draft holds are not proposed again, and stay off the drafts of other orders', () => {
    holds([['DESK', 5]]);
    sold('A', [['DESK', 1]]);
    sold('B', [['ASSEMBLY', 5]]);
    draftDocument('delivery', [['B', 1, 2]], { warehouse: undefined });
    model.deliver(all('A', 'B'), 'X');
    expect([draftOf('X-1'), draftOf('X-2')]).toEqual([
      { partner: 'NORTH', warehouse: 'MAIN', lines: [['A', 1, '1', 'piece']] },
      { partner: 'NORTH', warehouse: undefined, lines: [['B', 1, '3', 'hour']] },
    ]);
    expect(model.deliver('B', 'Y')).toMatchObject({ made: [] });
  });

  it('rule 36: one receipt for each supplier and warehouse, whatever address the orders have', () => {
    bought('P', [['DESK', 1]], { address: 'Dock 1' });
    bought('Q', [['DESK', 1]], { address: 'Dock 2' });
    expect(model.receive(all('P', 'Q'), 'X')).toMatchObject({ made: ['X-1'] });
  });

  it('rule 36: a line of an order that is not confirmed is passed over and named, and the others go on', () => {
    holds([['DESK', 9]]);
    sold('A', [['DESK', 2], ['ASSEMBLY', 1]]);
    sold('B', [['DESK', 3]]);
    for (const id of ['C', 'D']) sold(id, [['ASSEMBLY', 1]]);
    sell('E', [['DESK', 1]]);
    reopen('A');
    model.closeOrder('C');
    model.cancel('D');
    const passedOver = all('A', 'C', 'D', 'E');
    expect(model.deliver(all('A', 'B', 'C', 'D', 'E'), 'X')).toEqual({ ok: true, made: ['X-1'], passedOver });
    expect(draftOf('X-1').lines).toEqual([['B', 1, '3', 'piece']]);
    expect(model.deliver('A', 'Y')).toEqual({ ok: true, made: [], passedOver: all('A') });
  });

  it('rule 36: a draft takes from what is free only what its lines have not reserved there, down to zero', () => {
    holds([['DESK', 10]]);
    holds([['DESK', 6]], { to: 'SHOP' });
    sold('A', [['DESK', 6]]);
    sold('B', [['DESK', 4]], { reserve: 'by hand' });
    sold('C', [['DESK', 9, { warehouse: 'SHOP' }]], { reserve: 'by hand' });
    // A has 6 reserved in MAIN and nothing in SHOP, so a draft of 5 from SHOP leaves 1 of the 6 there.
    draftDocument('delivery', [['A', 1, 5]], { warehouse: 'SHOP', id: 'D' });
    expect(model.deliver('B', 'X')).toEqual({ ok: true, made: ['X-1'] });
    expect(draftOf('X-1').lines).toEqual([['B', 1, '4', 'piece']]);
    expect(model.deliver('C', 'Y')).toEqual({ ok: true, made: ['Y-1'], drafts: ['D'] });
    expect(draftOf('Y-1').lines).toEqual([['C', 1, '1', 'piece']]);
    // B's draft holds the 4 that are free, and 3 more do not take away what E has reserved itself.
    draftDocument('delivery', [['B', 1, 7]]);
    sold('E', [['DESK', 4]]);
    expect(reserved('E')).toEqual(['4']);
    expect(model.deliver('E', 'Z')).toEqual({ ok: true, made: ['Z-1'] });
  });

  it('rule 36: what a draft holds counts once for its own line, and not for another item', () => {
    holds([['DESK', 10], ['SCREW', 10]]);
    sold('A', [['DESK', 10], ['SCREW', 10]], { reserve: 'by hand' });
    draftDocument('delivery', [['A', 1, 3]], { id: 'D' });
    expect(model.deliver('A', 'X')).toEqual({ ok: true, made: ['X-1'], drafts: ['D'] });
    expect(draftOf('X-1').lines).toEqual([['A', 1, '7', 'piece'], ['A', 2, '10', 'piece']]);
  });

  it('rule 36: a receipt is for all that is open, a delivery not when too much is reserved', () => {
    holds([['DESK', 5]]);
    sold('A', [['DESK', 5]]);
    sold('B', [['DESK', 2]]);
    countOf('DESK', 3);
    expect(model.deliver('B', 'D')).toEqual({ ok: true, made: [] });
    model.deliver('A', 'E');
    expect(draftOf('E-1').lines).toEqual([['A', 1, '5', 'piece']]);
    bought('P', [['DESK', 7], ['ASSEMBLY', 1]]);
    model.receive('P', 'R');
    expect(draftOf('R-1').lines).toEqual([['P', 1, '7', 'piece'], ['P', 2, '1', 'hour']]);
  });

  it('rule 36: a service goes alone once no goods are open', () => {
    holds([['DESK', 1]]);
    sold('A', [['DESK', 1], ['ASSEMBLY', 1]]);
    expect(deliver([['A', 1, 1]])).toEqual(OK);
    model.deliver('A', 'D');
    expect(draftOf('D-1')).toEqual({ partner: 'NORTH', warehouse: undefined, lines: [['A', 2, '1', 'hour']] });
  });

  it('rule 36: orders share by order number, whichever is ticked first, and their units stay', () => {
    holds([['SCREW', 500]]);
    sold('B', [['SCREW', 2, { unit: 'box' }]], { reserve: 'by hand' });
    sold('A', [['SCREW', 2, { unit: 'box' }]], { reserve: 'by hand' });
    model.deliver([...all('A'), ...all('B')], 'D');
    expect(draftOf('D-1').lines).toEqual([['B', 1, '2', 'box'], ['A', 1, '0.5', 'box']]);
  });

  it('rule 37: a delivery is filled in, a receipt is not', () => {
    batch('L1');
    holds([['GLUE', 5, 'L1']]);
    sold('A', [['GLUE', 7], ['DESK', 1]]);
    draftDocument('delivery', [['A', 1, 7], ['A', 2, 1]], { id: 'D' });
    expect(model.fillDelivery('D')).toEqual(OK);
    expect(model.document('D').lines.map((one) => [one.line, one.orderLine, one.batch, one.quantity])).toEqual([[1, 1, 'L1', '5'], [2, 2, undefined, '1'], [3, 1, undefined, '2']]);
    bought('P', [['GLUE', 1]]);
    draftDocument('receipt', [['P', 1, 1]], { id: 'R' });
    expect(model.fillDelivery('R')).toEqual(refusedBy(37));
  });
});

describe('returns and reversals', () => {
  it('rule 38: from a posted document only, with its batch', () => {
    batch('L1');
    batch('L2');
    holds([['GLUE', 5, 'L1'], ['GLUE', 5, 'L2']]);
    sold('A', [['GLUE', 5]]);
    draftDocument('delivery', [['A', 1, 5, 'L1']], { id: 'D' });
    expect(sendBack('D', [[1, 1]])).toEqual(refusedBy(38));
    model.postDocument('D');
    expect(sendBack('D', [[1, 1, { batch: 'L2' }]])).toEqual(refusedBy(38));
    expect(sendBack('D', [[1, 3], [1, 3]])).toEqual(refusedBy(38));
    expect(sendBack('D', [[1, 3]], { id: 'B' })).toEqual(OK);
    expect(sendBack('B', [[1, 1]])).toEqual(refusedBy(38));
    expect(model.ledger().at(-1)).toMatchObject({ batch: 'L1', quantity: '3', reason: 'returned by customer' });
  });

  it('rule 38: a line that somebody adds to a return from a customer names no line of the delivery', () => {
    bought('P', [['DESK', 10]]);
    sold('A', [['DESK', 10]]);
    receive([['P', 1, 10]]);
    deliver([['A', 1, 10]], { id: 'D' });
    const save = (more: { returns: number; quantity: number }[]) => model.saveReturn({ id: 'back', of: 'D', lines: [{ line: 1, returns: 1, quantity: 2 }, ...more] });
    expect(model.proposeReturn('D', 'back')).toEqual({ ok: true, made: ['back'] });
    expect(save([{ returns: 1, quantity: 1 }])).toEqual(OK);
    expect(model.postDocument('back')).toEqual(refusedBy(38));
    expect(save([])).toEqual(OK);
    expect(model.postDocument('back')).toEqual(OK);
  });

  it('rule 38: a return that was reversed no longer counts', () => {
    holds([['DESK', 5]]);
    sold('A', [['DESK', 5]]);
    deliver([['A', 1, 5]], { id: 'D' });
    sendBack('D', [[1, 4]], { id: 'B' });
    expect(sendBack('D', [[1, 2]])).toEqual(refusedBy(38));
    takeBack('B');
    expect(sendBack('D', [[1, 2]])).toEqual(OK);
  });

  it('rule 38: what came back of another delivery does not count', () => {
    holds([['DESK', 10]]);
    sold('A', [['DESK', 10]]);
    deliver([['A', 1, 3]], { id: 'D' });
    deliver([['A', 1, 3]], { id: 'E' });
    expect(sendBack('D', [[1, 3]])).toEqual(OK);
    expect(sendBack('E', [[1, 3]])).toEqual(OK);
    expect(sendBack('E', [[1, 1]])).toEqual(refusedBy(38));
  });

  it('rules 16 and 39: an expired batch goes back to its supplier', () => {
    batch('L1', T(-1));
    bought('P', [['GLUE', 5]]);
    receive([['P', 1, 5, 'L1']], { id: 'R' });
    expect(sendBack('R', [[1, 2]])).toEqual(OK);
    expect(model.ledger().at(-1)).toMatchObject({ quantity: '-2', reason: 'returned to supplier' });
  });

  it('rule 40: a document is reversed once, by a manager, not on a day before its own', () => {
    holds([['DESK', 5]]);
    sold('A', [['DESK', 5]]);
    draftDocument('delivery', [['A', 1, 5]], { id: 'D' });
    expect(takeBack('D')).toEqual(refusedBy(18));
    model.postDocument('D');
    expect(model.reverseDocument('D', 'X', { date: T(-1) })).toEqual(refusedBy(18));
    expect(model.reverseDocument('D', 'X')).toEqual(OK);
    expect(takeBack('D')).toEqual(refusedBy(8));
    expect(takeBack('X')).toEqual(refusedBy(18));
    expect(model.ledger().slice(1)).toMatchObject([{ quantity: '-5', reverses: null }, { quantity: '5', reverses: 2, reason: 'sale' }]);
  });

  it('rule 40: the base quantity is taken off, whatever the unit holds now', () => {
    bought('P', [['SCREW', 600]]);
    receive([['P', 1, 2, { unit: 'box' }]], { id: 'R' });
    model.saveUnit('SCREW', 'box', 100);
    expect(takeBack('R')).toEqual(OK);
    expect([line('P').open, onHand('SCREW')]).toEqual(['600', '0']);
  });

  it('rule 40: a return is reversed on a closed order too, but not when more would be delivered than ordered', () => {
    holds([['DESK', 20]]);
    sold('A', [['DESK', 10]]);
    deliver([['A', 1, 10]], { id: 'D' });
    sendBack('D', [[1, 2, REPLACED]], { id: 'B' });
    model.closeOrder('A');
    expect(takeBack('B')).toEqual(OK);
    expect(line('A')).toMatchObject({ returned: '0', toBeReplaced: '0', open: '0' });
  });

  it('rule 40: of a return, only the lines with a wanted replacement are checked by rule 35 when it is reversed', () => {
    model.saveItem({ ...ITEMS.DESK, mayBeDeliveredAbove: 10 });
    holds([['DESK', 11], ['SCREW', 10]]);
    sold('A', [['DESK', 10], ['SCREW', 5]]);
    deliver([['A', 1, 11], ['A', 2, 5]], { id: 'D' });
    sendBack('D', [[1, 1], [2, 1, REPLACED]], { id: 'R' });
    model.saveItem({ ...ITEMS.DESK, mayBeDeliveredAbove: 0 });
    deliver([['A', 2, 1]], { id: 'E' });
    expect(takeBack('R')).toEqual(refusedBy(35));
    takeBack('E');
    expect(takeBack('R')).toEqual(OK);
  });
});

describe('reserving', () => {
  it('rule 41: Release of a ticked line keeps the others and sets the order to by hand', () => {
    holds([['DESK', 5], ['SCREW', 5]]);
    sold('A', [['DESK', 3], ['SCREW', 3]]);
    expect(model.release('A', { lines: [2] })).toEqual(OK);
    expect([line('A', 1).reserved, line('A', 2).reserved, model.order('A').reserve]).toEqual(['3', '0', 'by hand']);
    model.shareOut();
    expect(line('A', 2).reserved).toBe('0');
    model.closeOrder('A');
    expect(model.release('A')).toEqual(refusedBy(41));
    expect(model.reserve('A')).toEqual(refusedBy(41));
  });

  it('rule 41: Reserve sets the order to when confirmed, and an order to a supplier reserves nothing', () => {
    sold('A', [['DESK', 5]], { reserve: 'by hand' });
    expect(model.reserve('A')).toEqual(OK);
    expect(model.order('A').reserve).toBe('when confirmed');
    bought('P', [['DESK', 5]]);
    holds([['DESK', 9]]);
    bought('Q', [['DESK', 5]]);
    model.shareOut();
    expect(reserved('A', 'P', 'Q')).toEqual(['5', '0', '0']);
  });

  it('rule 42: taking back a receipt or a transfer takes reserved stock too', () => {
    holds([['DESK', 5]], { id: 'M' });
    sold('A', [['DESK', 3]]);
    expect(model.reverse('M', 'X')).toMatchObject({ rule: 42, reservedFor: ['A'] });
    expect(onHand()).toBe('5');
    move('transfer', [['DESK', 2]], { id: 'T' });
    sold('B', [['DESK', 1, { warehouse: 'SHOP' }]]);
    expect(model.reverse('T', 'Y')).toEqual(refusedBy(42));
  });

  it('rule 42: an expired batch is not usable, so taking it leaves the reservations alone', () => {
    batch('L1', T(-1));
    batch('L2');
    holds([['GLUE', 5, 'L1'], ['GLUE', 5, 'L2']]);
    sold('A', [['GLUE', 5]]);
    expect(move('transfer', [['GLUE', 5, 'L1']])).toEqual(OK);
    expect(move('transfer', [['GLUE', 1, 'L2']])).toEqual(refusedBy(42));
  });

  it('rule 42: a delivery may take its own reservation and what is free, not that of others', () => {
    holds([['DESK', 10]]);
    sold('A', [['DESK', 4]]);
    sold('B', [['DESK', 9]], { reserve: 'by hand' });
    expect(deliver([['B', 1, 7]])).toEqual(refusedBy(42));
    expect(deliver([['B', 1, 6]])).toEqual(OK);
  });

  it('rule 42: what stays reserved for one line does not cover another line of the delivery', () => {
    holds([['DESK', 10]]);
    sold('A', [['DESK', 10]]);
    sold('B', [['DESK', 5]]);
    expect(deliver([['A', 1, 1], ['B', 1, 5]])).toMatchObject({ rule: 42, reservedFor: ['A'] });
  });

  it('rule 42: a refusal names who holds these goods in this warehouse', () => {
    holds([['DESK', 5]]);
    holds([['DESK', 5]], { to: 'SHOP' });
    holds([['SCREW', 5]]);
    sold('A', [['DESK', 5]]);
    sold('B', [['DESK', 5, { warehouse: 'SHOP' }]]);
    sold('C', [['SCREW', 5]]);
    sold('D', [['DESK', 5]]);
    expect(issue([['DESK', 1]])).toMatchObject({ rule: 42, reservedFor: ['A'] });
  });

  it('rule 42: goods bought for an order go back without its reservation where there is enough, or where it reserves elsewhere', () => {
    sold('S', [['DESK', 5]]);
    bought('P', [['DESK', 5, FOR('S')]]);
    receive([['P', 1, 5]], { id: 'R' });
    holds([['DESK', 5]]);
    expect(sendBack('R', [[1, 4]])).toEqual(OK);
    expect(reserved('S')).toEqual(['5']);

    holds([['SCREW', 5]], { to: 'SHOP' });
    sold('T', [['SCREW', 5, { warehouse: 'SHOP' }]]);
    bought('Q', [['SCREW', 5, FOR('T')]]);
    receive([['Q', 1, 5]], { id: 'R2' });
    sold('N', [['SCREW', 5]]);
    expect(sendBack('R2', [[1, 5]])).toMatchObject({ rule: 42, reservedFor: ['N'] });
    expect(reserved('T', 'N')).toEqual(['5', '5']);
  });

  it('rule 42: each line gives back no more than the posting takes out for it', () => {
    sold('S', [['DESK', 5]]);
    sold('T', [['DESK', 5]]);
    bought('P', [['DESK', 5, FOR('S')], ['DESK', 5, FOR('T')]]);
    receive([['P', 1, 5], ['P', 2, 5]], { id: 'R' });
    expect(sendBack('R', [[1, 2], [2, 1]])).toEqual(OK);
    expect(reserved('S', 'T')).toEqual(['3', '4']);
  });

  it('rule 42: what is refused leaves a reservation for bought goods as it was', () => {
    sold('S', [['DESK', 5]]);
    bought('P', [['DESK', 5, FOR('S')], ['SCREW', 5]]);
    receive([['P', 1, 5], ['P', 2, 5]], { id: 'R' });
    sold('N', [['SCREW', 5]]);
    // The desks alone could go back; the screws of the same document are reserved for somebody else.
    expect(sendBack('R', [[1, 2], [2, 1]])).toMatchObject({ rule: 42, reservedFor: ['N'] });
    expect([line('S').reserved, onHand()]).toEqual(['5', '5']);
    expect(sendBack('R', [[1, 2]])).toEqual(OK);
    expect(line('S').reserved).toBe('3');
  });

  it('rule 42: the hourly check finds what is reserved beyond stock once, and again when it has been gone', () => {
    holds([['DESK', 5]]);
    sold('B', [['DESK', 2, { due: T(5) }]]);
    sold('A', [['DESK', 3, { due: T(2) }]]);
    expect(model.checkReserved()).toEqual([]);
    countOf('DESK', 4);
    expect(model.checkReserved()).toEqual([{ item: 'DESK', warehouse: 'MAIN', usable: '4', reserved: '5', orders: ['A', 'B'] }]);
    expect(model.checkReserved()).toEqual([]);
    holds([['DESK', 1]]);
    expect(model.checkReserved()).toEqual([]);
    issue([['DESK', 1]], 'scrap');
    expect(model.checkReserved()).toHaveLength(1);
  });

  it('rule 43: who comes first', () => {
    sold('A', [['DESK', 1, { due: T(2) }], ['DESK', 1, { due: T(1) }], ['DESK', 1, { due: T(1) }]]);
    sell('B', [['DESK', 1, { due: T(1) }]]);
    sold('C', [['DESK', 1, { due: T(1) }]]);
    confirm('B');
    const got = () => [line('A', 1), line('A', 2), line('A', 3), line('B'), line('C')].map((one) => one.reserved).join('');
    const steps = [];
    for (let n = 0; n < 5; n++) {
      holds([['DESK', 1]]);
      model.shareOut();
      steps.push(got());
    }
    // C was confirmed before B, although B has the lower number.
    expect(steps).toEqual(['01000', '01100', '01101', '01111', '11111']);
  });

  it('rule 43: lines without a date come last, whenever they were confirmed', () => {
    sold('A', [['DESK', 1]]);
    sold('B', [['DESK', 1, { due: T(5) }]]);
    sold('C', [['DESK', 1]]);
    sold('D', [['DESK', 1, { due: T(3) }]]);
    const order: string[] = [];
    for (let i = 0; i < 4; i++) {
      holds([['DESK', 1]]);
      model.shareOut();
      order.push(...['A', 'B', 'C', 'D'].filter((id) => line(id).reserved === '1' && !order.includes(id)));
    }
    expect(order).toEqual(['D', 'B', 'A', 'C']);
  });

  it('rule 44: a delivery from another warehouse, and a return, leave the reservation as far as it is open', () => {
    holds([['DESK', 5]]);
    holds([['DESK', 9]], { to: 'SHOP' });
    sold('A', [['DESK', 10]]);
    deliver([['A', 1, 3]], { warehouse: 'SHOP', id: 'D' });
    expect(reserved('A')).toEqual(['5']);
    sendBack('D', [[1, 1]]);
    expect(reserved('A')).toEqual(['5']);
    sendBack('D', [[1, 1]], { warehouse: 'MAIN' });
    expect(reserved('A')).toEqual(['5']);
    deliver([['A', 1, 4]], { warehouse: 'SHOP' });
    expect(reserved('A')).toEqual(['3']);
  });

  it('rule 45: a receipt adds to what is reserved, up to what is open', () => {
    holds([['DESK', 2]]);
    sold('S', [['DESK', 6]]);
    bought('P', [['DESK', 9, FOR('S')]]);
    receive([['P', 1, 3]]);
    expect(line('S').reserved).toBe('5');
    receive([['P', 1, 3]]);
    expect([line('S').reserved, free()]).toEqual(['6', '2']);
  });

  it('rule 45: a batch that expires today can still be reserved', () => {
    batch('L1', T());
    sold('S', [['GLUE', 6]]);
    bought('P', [['GLUE', 6, FOR('S')]]);
    receive([['P', 1, 6, 'L1']]);
    expect(line('S').reserved).toBe('6');
  });
});

describe('running low, services and warehouses', () => {
  it('rule 47: one order for each supplier, and what has none is named', () => {
    for (const item of ['DESK', 'SCREW', 'OIL']) model.saveLevel({ item, warehouse: 'MAIN', minimum: 5, target: 9 });
    model.saveLevel({ item: 'SCREW', warehouse: 'SHOP', minimum: 5, target: 8 });
    model.saveItem({ ...ITEMS.SCREW, supplier: 'MILL' });
    model.saveSupplier({ code: 'MILL', currency: 'EUR' });
    model.saveSupplierItem({ item: 'SCREW', supplier: 'MILL', unit: 'piece', currency: 'EUR', price: '0.03' });
    holds([['OIL', 5]]);
    const levels = [{ item: 'DESK', warehouse: 'MAIN' }, ...SCREW_IN_MAIN, { item: 'SCREW', warehouse: 'SHOP' }, { item: 'OIL', warehouse: 'MAIN' }];
    expect(model.orderLow(levels, 'P')).toEqual({
      ok: true, made: ['P-1'],
      left: [{ item: 'DESK', warehouse: 'MAIN', why: 'no supplier' }, { item: 'OIL', warehouse: 'MAIN', why: 'nothing left to order' }],
    });
    expect(model.order('P-1')).toMatchObject({
      partner: 'MILL', currency: 'EUR', date: T(), status: 'draft',
      lines: [{ item: 'SCREW', warehouse: 'MAIN', quantity: '9', price: '0.03' }, { item: 'SCREW', warehouse: 'SHOP', quantity: '8' }],
    });
    expect(model.orderLow(levels.slice(0, 1), 'Q', { supplier: 'PAINTCO' })).toEqual({ ok: true, made: ['Q-1'] });
    expect(model.order('Q-1').partner).toBe('PAINTCO');
  });

  it('rule 47: an inactive supplier gets no draft, the preferred one is named with the line and the chosen one refused', () => {
    level(5, 9);
    model.saveItem({ ...ITEMS.SCREW, supplier: 'MILL' });
    model.saveSupplier({ code: 'MILL', currency: 'EUR', active: false });
    expect(model.orderLow(SCREW_IN_MAIN, 'P')).toEqual({ ok: true, made: [], left: [{ item: 'SCREW', warehouse: 'MAIN', why: 'no supplier' }] });
    expect(model.orderLow(SCREW_IN_MAIN, 'P', { supplier: 'MILL' })).toMatchObject({ ok: false, rule: 29 });
    expect(model.orderLow(SCREW_IN_MAIN, 'P', { supplier: 'PAINTCO' })).toEqual({ ok: true, made: ['P-1'] });
    // Also when there is nothing left to order.
    expect(model.orderLow(SCREW_IN_MAIN, 'Q', { supplier: 'MILL' })).toMatchObject({ ok: false, rule: 29 });
  });

  it('rule 47: a cancelled draft asks for nothing, and one for another warehouse neither', () => {
    model.saveItem({ ...ITEMS.SCREW, supplier: 'MILL' });
    level(5, 9);
    buy('P', [['SCREW', 4], ['SCREW', 2, { warehouse: 'SHOP' }]]);
    model.cancel('P');
    buy('Q', [['SCREW', 2, { warehouse: 'SHOP' }], ['SCREW', 3]]);
    expect(model.orderLow(SCREW_IN_MAIN, 'R')).toEqual({ ok: true, made: ['R-1'], partly: ['Q'] });
    expect(line('R-1').quantity).toBe('6');
    expect(model.orderLow(SCREW_IN_MAIN, 'X')).toMatchObject({ made: [], drafts: ['Q', 'R-1'] });
  });

  it('rule 47: a reopened order is in projected, and not taken off once more', () => {
    level(10, 50);
    bought('P', [['SCREW', 4]]);
    reopen('P');
    model.orderLow(SCREW_IN_MAIN, 'X', { supplier: 'MILL' });
    expect(line('X-1').quantity).toBe('46');
  });

  it('rule 48: projected counts the open lines of this item in this warehouse', () => {
    level(10, 50);
    holds([['SCREW', 9]]);
    bought('P', [['SCREW', 3], ['DESK', 100], ['SCREW', 100, { warehouse: 'SHOP' }]]);
    sold('A', [['SCREW', 5], ['DESK', 30], ['SCREW', 20, { warehouse: 'SHOP' }]]);
    expect(runsLow()).toEqual({ projected: '7', low: true, suggested: '43' });
  });

  it('rule 48: an inactive item has no projected quantity', () => {
    level(5, 9);
    sold('A', [['SCREW', 3]]);
    expect(runsLow()).toEqual({ projected: '-3', low: true, suggested: '12' });
    model.saveItem({ ...ITEMS.SCREW, active: false });
    expect(runsLow()).toEqual({ projected: null, low: false, suggested: null });
    expect(model.orderLow(SCREW_IN_MAIN, 'P', { supplier: 'MILL' })).toMatchObject({ made: [], left: [{ why: 'nothing left to order' }] });
  });

  it('rule 50: an item on an order keeps its kind, unit and decimals', () => {
    sell('A', [['DESK', 1]]);
    expect(model.saveItem({ ...ITEMS.DESK, kind: 'service' })).toEqual(refusedBy(50));
    expect(model.saveItem({ ...ITEMS.DESK, unit: 'pair' })).toEqual(refusedBy(50));
    expect(model.saveItem({ ...ITEMS.DESK, decimals: 2 })).toEqual(refusedBy(50));
    // Rule 4 of stage 1 alone holds the batches, and a kind that is left out is stock.
    expect(model.saveItem({ ...ITEMS.DESK, kind: 'stock', batches: true })).toEqual(OK);
    model.deleteOrder('A');
    expect(model.saveItem({ ...ITEMS.DESK, kind: 'service' })).toEqual(OK);
    holds([['OIL', 1]]);
    expect(model.saveItem({ ...ITEMS.OIL, kind: 'service' })).toEqual(refusedBy(50));
  });

  it('rule 50: a service has no batches', () => {
    expect(model.saveItem({ ...ITEMS.ASSEMBLY, batches: true })).toEqual(refusedBy(50));
    expect(model.saveBatch({ item: 'ASSEMBLY', number: 'L1' })).toEqual(refusedBy(50));
  });

  it('rule 50: a draft movement of an item that has become a service is not posted', () => {
    model.save({ id: 'M', type: 'receipt', reason: 'purchase', to: 'MAIN', lines: [{ item: 'DESK', quantity: 1 }] });
    model.saveItem({ ...ITEMS.DESK, kind: 'service' });
    expect(model.post('M')).toEqual(refusedBy(50));
  });

  it('rule 11: a warehouse with open lines of live orders stays active', () => {
    sold('A', [['DESK', 1, { warehouse: 'SHOP' }]]);
    expect(model.saveWarehouse('SHOP', false)).toEqual(refusedBy(11));
    reopen('A');
    expect(model.saveWarehouse('SHOP', false)).toEqual(refusedBy(11));
    expect(model.saveWarehouse('SHOP', true)).toEqual(OK);
    sold('B', [['DESK', 1]]);
    model.closeOrder('A');
    expect(model.saveWarehouse('SHOP', false)).toEqual(OK);
  });
});

describe('who may do what', () => {
  const SETS: PermissionSet[] = ['employee', 'clerk', 'manager', 'master data', 'sees costs', 'sales', 'purchasing'];
  /** The sets that are let in. Whoever is may still be refused for another reason, and everybody starts from the same. */
  const letIn = (work: (by: PermissionSet[]) => Answer) => SETS.filter((set) => {
    begin();
    holds([['DESK', 9]]);
    sold('A', [['DESK', 5]]);
    bought('P', [['DESK', 5]]);
    deliver([['A', 1, 1]], { id: 'D' });
    receive([['P', 1, 1]], { id: 'R' });
    draftDocument('delivery', [['A', 1, 1]], { id: 'D2' });
    draftDocument('receipt', [['P', 1, 1]], { id: 'R2' });
    const answer = work([set]);
    return answer.ok || answer.rule !== 'role';
  });
  const STOCK: PermissionSet[] = ['clerk', 'manager'];

  it.each<[string, PermissionSet[], (by: PermissionSet[]) => Answer]>([
    ['write a customer', ['master data'], (by) => model.saveCustomer({ code: 'EAST' }, by)],
    ['write a supplier', ['master data'], (by) => model.saveSupplier({ code: 'EAST' }, by)],
    ['write a sales price', ['master data'], (by) => model.addSalesPrice({ item: 'DESK', unit: 'piece', currency: 'USD', from: T(), price: 1 }, by)],
    ['write a supplier item', ['purchasing'], (by) => model.saveSupplierItem({ item: 'DESK', supplier: 'MILL', unit: 'piece', currency: 'USD' }, by)],
    ...([['A', 'sales'], ['P', 'purchasing']] as const).flatMap(([id, set]) => ([
      [`write order ${id}`, [set], (by) => model.saveOrder({ id: 'N', kind: model.order(id).kind, partner: model.order(id).partner, lines: [] }, by)],
      [`delete order ${id}`, [set], (by) => model.deleteOrder(id, by)],
      [`confirm order ${id}`, [set], (by) => model.confirm(id, by)],
      [`reopen order ${id}`, [set], (by) => model.reopen(id, by)],
      [`close order ${id}`, [set], (by) => model.closeOrder(id, by)],
      [`cancel order ${id}`, [set], (by) => model.cancel(id, by)],
      [`change the dates of order ${id}`, [set], (by) => model.changeDates(id, [1], T(1), by)],
      [`copy order ${id}`, [set], (by) => model.copyOrder(id, 'N', by)],
    ] as [string, PermissionSet[], (by: PermissionSet[]) => Answer][])),
    ['order what is low', ['purchasing'], (by) => model.orderLow([], 'X', { by })],
    ['reserve', ['manager', 'sales'], (by) => model.reserve('A', by)],
    ['release', ['manager', 'sales'], (by) => model.release('A', { by })],
    ['deliver', [...STOCK, 'sales'], (by) => model.deliver('A', 'X', by)],
    ['receive', [...STOCK, 'purchasing'], (by) => model.receive('P', 'X', by)],
    ['write a delivery', [...STOCK, 'sales'], (by) => model.saveDocument({ id: 'X', kind: 'delivery', partner: 'NORTH', lines: [] }, by)],
    ['write a receipt', [...STOCK, 'purchasing'], (by) => model.saveDocument({ id: 'X', kind: 'receipt', partner: 'MILL', lines: [] }, by)],
    ['write a return from a customer', [...STOCK, 'sales'], (by) => model.saveReturn({ id: 'X', of: 'D', lines: [] }, by)],
    ['write a return to a supplier', [...STOCK, 'purchasing'], (by) => model.saveReturn({ id: 'X', of: 'R', lines: [] }, by)],
    ['fill in batches', [...STOCK, 'sales'], (by) => model.fillDelivery('D2', by)],
    ['delete a draft delivery', [...STOCK, 'sales'], (by) => model.deleteDocument('D2', by)],
    ['delete a draft receipt', [...STOCK, 'purchasing'], (by) => model.deleteDocument('R2', by)],
    ['post a delivery', STOCK, (by) => model.postDocument('D2', by)],
    ['post a receipt', STOCK, (by) => model.postDocument('R2', by)],
    ['reverse a delivery', ['manager'], (by) => model.reverseDocument('D', 'X', { by })],
    ['reverse a receipt', ['manager'], (by) => model.reverseDocument('R', 'X', { by })],
  ])('%s: %j', (_name, sets, work) => expect(letIn(work)).toEqual(sets));
});

describe('what must hold after every step', () => {
  // 5 of 10 are delivered, 1 is sent back for a replacement, and 2 of the 6 open ones are reserved.
  const books = (patch: { line?: object; order?: object; document?: object } = {}): Books => ({
    orders: [{
      id: 'A', kind: 'sales', status: 'confirmed', revision: 1, ...patch.order,
      lines: [{ line: 1, item: 'DESK', ordered: '10', delivered: '5', returned: '1', toBeReplaced: '1', open: '6', reserved: '2', ...patch.line }],
    }],
    documents: [
      { id: 'D', kind: 'delivery', status: 'posted', lines: [{ order: 'A', orderLine: 1, baseQuantity: '5' }], ...patch.document },
      { id: 'B', kind: 'return', status: 'posted', lines: [{ order: 'A', orderLine: 1, baseQuantity: '1', replacement: true }] },
      { id: 'X', kind: 'delivery', status: 'draft', lines: [{ order: 'A', orderLine: 1 }] },
    ],
    items: [{ code: 'DESK', decimals: 0, mayExceed: '50', mayBeDeliveredAbove: '0' }],
    free: [],
  });

  it('is found when it is broken', () => {
    expect(broken(books())).toEqual([]);
    expect(broken(books({ line: { delivered: '6' } }))).toContain('A line 1: delivered is 6, and 5 by the documents in force');
    expect(broken(books({ document: { status: 'reversed' } }))).toContain('A line 1: delivered is 5, and 0 by the documents in force');
    expect(broken(books({ line: { open: '5' } }))).toEqual(['A line 1: open is 5']);
    expect(broken(books({ line: { reserved: '7' } }))).toEqual(['A line 1: reserved is 7 of 6 open']);
    expect(broken(books({ line: { reserved: '-1' } }))).toEqual(['A line 1: reserved is -1 of 6 open']);
    expect(broken(books({ order: { status: 'closed' }, line: { open: '0' } }))).toContain('A line 1: reserved is 2 on an order that is not live');
    expect(broken(books({ line: { ordered: '3', open: '0', reserved: '0' } }))).toEqual(['A line 1: rule 35: 5 delivered, 1 to be replaced, at most 3']);
    expect(broken(books({ order: { status: 'cancelled' }, line: { open: '0', reserved: '0' } }))).toEqual(['D is in force and names A, cancelled', 'B is in force and names A, cancelled']);
    expect(broken(books({ order: { status: 'draft', revision: 0 }, line: { open: '0', reserved: '0' } }))).toHaveLength(2);
    expect(broken(books({ order: { status: 'draft', revision: 1 } }))).toEqual([]);
    expect(broken(books({ line: { toBeReplaced: '2', open: '7' } }))).toContain('A line 1: to be replaced is 2 of 1 returned');
    expect(broken(books({ line: { returned: '6' } }))).toContain('A line 1: returned is 6 of 5 delivered');
    expect(broken(books({ line: { toBeReplaced: '-1' } }))).toContain('A line 1: to be replaced is -1 of 1 returned');
    expect(broken(books({ line: { ordered: '4', open: '0', reserved: '0' } }))).toEqual([]);
    expect(broken({ ...books(), orders: [] })).toEqual(['D is in force and names A, which is gone', 'B is in force and names A, which is gone']);
  });

  it('is asked of each line by itself, and with the percentage of its item', () => {
    // 11 of 10 desks are delivered, and 10.01 of 9.1 litres.
    const [desk, oil] = [['DESK', '10', '11'], ['OIL', '9.1', '10.01']].map(([item, ordered, delivered], index) => (
      { line: index + 1, item, ordered, delivered, returned: '0', toBeReplaced: '0', open: '0', reserved: '0' }
    ));
    const order = { id: 'A', kind: 'sales' as const, status: 'confirmed', revision: 1 };
    const document = (quantities: string[]) => ({
      id: 'D', kind: 'delivery' as const, status: 'posted', lines: quantities.map((baseQuantity, index) => ({ order: 'A', orderLine: index + 1, baseQuantity })),
    });
    const items = (mayBeDeliveredAbove: string) => ['DESK', 'OIL'].map((code, decimals) => ({ code, decimals, mayExceed: '0', mayBeDeliveredAbove }));
    const books = { orders: [{ ...order, lines: [desk, oil] }, { ...order, id: 'B', lines: [{ ...desk, delivered: '0', open: '10' }] }], documents: [document(['11', '10.01'])], free: [] };
    // 10 percent more is 11 and 10.01, rounded down to 10.0 in one decimal.
    expect(broken({ ...books, items: items('10') })).toEqual(['A line 2: rule 35: 10.01 delivered, 0 to be replaced, at most 10']);
    expect(broken({ ...books, items: items('9.99') })).toHaveLength(2);
    expect(broken({ ...books, items: items('11') })).toEqual([]);
    // What is received has the other percentage.
    const bought = { ...books, orders: books.orders.map((one) => ({ ...one, kind: 'purchase' as const })) };
    expect(broken({ ...bought, items: items('11') })).toHaveLength(2);
    expect(broken({ ...bought, items: items('0').map((one) => ({ ...one, mayExceed: '11' })) })).toEqual([]);
  });

  it('is read from the model, for every item and warehouse that has stock or is on an order', () => {
    holds([['SCREW', 3]]);
    sold('A', [['DESK', 1, { warehouse: 'SHOP' }], ['ASSEMBLY', 2]]);
    // The highest percentage there was, whatever it is now.
    for (const mayExceed of [5, 10, 0]) model.saveItem({ ...ITEMS.DESK, mayExceed, mayBeDeliveredAbove: mayExceed / 2 });
    const { free, items } = booksOf(model);
    expect(free).toEqual([{ item: 'SCREW', warehouse: 'MAIN', free: '3' }, { item: 'DESK', warehouse: 'SHOP', free: '0' }]);
    expect(items).toEqual([{ code: 'DESK', decimals: 0, mayExceed: '10', mayBeDeliveredAbove: '5' }, { code: 'ASSEMBLY', decimals: 2, mayExceed: '0', mayBeDeliveredAbove: '0' }]);
  });

  it('names goods whose free stock was taken', () => {
    const free = (quantity: string) => ({ ...books(), free: [{ item: 'DESK', warehouse: 'MAIN', free: quantity }] });
    expect(takenFromReserved(free('2'), free('0'))).toEqual([]);
    expect(takenFromReserved(free('-3'), free('-3'))).toEqual([]);
    expect(takenFromReserved(free('2'), free('-1'))).toEqual(['DESK in MAIN: free 2, then -1']);
    expect(takenFromReserved(free('-1'), free('-2'))).toHaveLength(1);
    expect(takenFromReserved(books(), free('-1'))).toEqual(['DESK in MAIN: free 0, then -1']);
    const all = (...quantities: string[]) => ({
      ...books(), free: [['OIL', 'MAIN'], ['DESK', 'SHOP'], ['DESK', 'MAIN']].map(([item, warehouse], index) => ({ item, warehouse, free: quantities[index] })),
    });
    expect(takenFromReserved(all('-5', '-5', '0'), all('-5', '-5', '-1'))).toEqual(['DESK in MAIN: free 0, then -1']);
  });
});
