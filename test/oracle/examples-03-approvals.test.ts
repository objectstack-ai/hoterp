import { beforeEach, describe, expect, it } from 'vitest';
import { change, confirm, deliver, holds, model, OK, refusedBy, reopen, sell, sendBack, setLine, sold } from './bench';
import { beginMoney, billed, credit, figuresOf, taxRate, write } from './money-bench';
import type { PermissionSet } from './roles';

// The model against EX-03-214, 215, 217, 219 and 220 of docs/stages/03/examples.md, which came with the sixth batch of additions, on 27
// December: approvals of credit (rule 85). Each number of an example below is the example's. Of 217 only who takes an approval back is here.

beforeEach(beginMoney);

const A1 = { order: 'A', line: 1 };
const approve = (id = 'A') => expect(model.money.approveCredit(id, ['accounts manager'])).toEqual(OK);
const isApproved = (id = 'A') => model.order(id).approved;
const limit = (most: number | null, onHold = false) => expect(model.money.setCredit('NORTH', { limit: most, onHold })).toEqual(OK);
/** NORTH's order A, approved and confirmed above its limit. */
const approved = (...order: Parameters<typeof sell>) => {
  sell(...order);
  expect(model.confirm('A')).toEqual(refusedBy(85));
  approve();
  confirm('A');
};
const add = (item: string, quantity: number, price: number, more = {}) => expect(change('A', (lines) => [...lines, { item, quantity, price, warehouse: 'MAIN', ...more }])).toEqual(OK);

describe('EX-03-214 an approval that is used up', () => {
  const fiveOrdered = (delivered: number, more = {}) => {
    holds([['DESK', 5]]);
    limit(100);
    approved('A', [['DESK', 5, { price: 100, ...more }]]);
    expect(deliver([['A', 1, delivered]], { id: 'D' })).toEqual(OK);
    const id = billed('A');
    reopen('A');
    return id;
  };
  it('new goods do not take the place of those that are billed', () => {
    fiveOrdered(5);
    expect(setLine('A', 1, { price: 0.01 })).toEqual(OK);
    add('DESK', 4, 120);
    expect(model.money.orderTotals('A').total).toBe('480.05');
    expect(model.confirm('A')).toMatchObject({ rule: 85, says: expect.stringContaining('would owe 980,') });
    approve();
    confirm('A');
  });
  it('a lower price alone asks for nothing', () => {
    fiveOrdered(5);
    expect(setLine('A', 1, { price: 90 })).toEqual(OK);
    confirm('A');
    expect(isApproved()).toBe(true);
  });
  it('a part is billed, and only a date is changed', () => {
    fiveOrdered(2);
    expect(setLine('A', 1, { due: '2099-01-01' })).toEqual(OK);
    confirm('A');
    expect(isApproved()).toBe(true);
  });

  // Points of rule 85 that no example reaches. 500.00 are approved.
  const confirmsWith = (price: number) => {
    add('DESK', 1, price);
    return model.confirm('A').ok;
  };
  it.each([[0, true], [0.01, false]])('what is not billed counts at the new price, and never with less than nothing: %d more', (more, isEnough) => {
    fiveOrdered(2);
    // 2 at 100.00 and 3 at 10.00.
    expect(setLine('A', 1, { price: 10 })).toEqual(OK);
    expect(confirmsWith(270 + more)).toBe(isEnough);
  });
  it.each([[0, true], [0.01, false]])('what a credit gave back is billed no more: %d more', (more, isEnough) => {
    const id = fiveOrdered(5);
    confirm('A');
    expect(sendBack('D', [[1, 2]])).toEqual(OK);
    expect(credit(id, { quantity: 2 })).toEqual(OK);
    reopen('A');
    // 3 at 100.00, and 2 at 10.00 that are neither here nor billed.
    expect(setLine('A', 1, { price: 10 })).toEqual(OK);
    expect(confirmsWith(180 + more)).toBe(isEnough);
  });
  it.each([[0, true], [0.01, false]])('a discount makes the price lower as well: %d more', (more, isEnough) => {
    fiveOrdered(2, { discount: 0 });
    expect(setLine('A', 1, { discount: 50 })).toEqual(OK);
    expect(confirmsWith(150 + more)).toBe(isEnough);
  });
  it('a bill line that is not dearer counts as the order has it', () => {
    fiveOrdered(2);
    expect(setLine('A', 1, { price: 101 })).toEqual(OK);
    expect(model.confirm('A')).toEqual(refusedBy(85));
    expect(setLine('A', 1, { price: 100 })).toEqual(OK);
    confirm('A');
  });
  it.each([[0, true], [0.01, false]])('goods are counted with the tax of their bill: %d more', (more, isEnough) => {
    fiveOrdered(2, { taxRate: taxRate(20) });
    // 600.00 are approved. 2 at 120.00, and 3 at 10.00 with 20 percent.
    expect(setLine('A', 1, { price: 10 })).toEqual(OK);
    expect(confirmsWith(324 + more)).toBe(isEnough);
  });
});

describe('EX-03-215 an approval taken back', () => {
  it('counts for the next Confirm and, while the customer is on hold, for the next delivery', () => {
    holds([['DESK', 5]]);
    limit(100, true);
    sell('A', [['DESK', 5, { price: 100 }]]);
    const { says } = model.confirm('A') as { says: string };
    expect(says).toContain('NORTH');
    expect(says).not.toMatch(/\d/);
    approve();
    confirm('A');
    expect(deliver([['A', 1, 2]])).toEqual(OK);
    expect(model.money.takeApprovalBack('A')).toEqual(OK);
    expect(isApproved()).toBe(false);
    expect(deliver([['A', 1, 3]], { id: 'D' })).toEqual(refusedBy(85));
    limit(100);
    expect(model.postDocument('D')).toEqual(OK);
    reopen('A');
    expect(model.confirm('A')).toMatchObject({ rule: 85, says: expect.stringContaining('would owe 500,') });
  });
  it('rule 85: it is refused where there is no approval', () => {
    sold('A', [['DESK', 1]]);
    expect(model.money.takeApprovalBack('A')).toEqual(refusedBy(85));
  });
  it('rule 85: Approve credit is for a draft, reopened or confirmed order', () => {
    sell('A', [['DESK', 1]]);
    for (const next of [confirm, reopen]) {
      approve();
      next('A');
    }
    approve();
    expect(model.money.takeApprovalBack('A')).toEqual(OK);
    expect(model.closeOrder('A')).toEqual(OK);
    expect(model.money.approveCredit('A')).toMatchObject({ rule: 85, says: 'A is closed' });
    expect(isApproved()).toBe(false);
  });
});

it('EX-03-284 an approval on an order that is over', () => {
  for (const id of ['A', 'B']) {
    sold(id, [['DESK', 1]]);
    expect(model.money.approveCredit(id)).toEqual(OK);
  }
  expect(model.cancel('A')).toEqual(OK);
  for (const press of [model.money.takeApprovalBack, model.money.approveCredit]) expect(press('A')).toMatchObject({ rule: 85, says: 'A is cancelled' });
  expect(isApproved('A')).toBe(true);
  expect(model.closeOrder('B')).toEqual(OK);
  expect(model.money.takeApprovalBack('B')).toEqual(OK);
  expect(isApproved('B')).toBe(false);
  expect(model.money.approveCredit('B')).toMatchObject({ rule: 85, says: 'B is closed' });
});

it('EX-03-217 who takes an approval back', () => {
  sell('A', [['DESK', 1]]);
  approve();
  for (const who of ['sales', 'accounts'] satisfies PermissionSet[]) expect(model.money.takeApprovalBack('A', [who]).ok, who).toBe(false);
  expect(model.money.takeApprovalBack('A', ['accounts manager'])).toEqual(OK);
});

describe('EX-03-219 ordered in gallons, billed in litres', () => {
  beforeEach(() => {
    holds([['OIL', 2000]]);
    limit(100);
    approved('A', [['OIL', 1000, { unit: 'US gallon', price: 7 }]]);
    expect(deliver([['A', 1, 2000, { unit: 'litre' }]])).toEqual(OK);
    expect(write({ id: 'B', side: 'sales', kind: 'bill', partner: 'NORTH', lines: [{ goods: A1, quantity: 2000, unit: 'litre' }] })).toEqual(OK);
    expect([model.money.showBill('B').lines[0].price, figuresOf('B').total]).toEqual(['1.84921', '3698.42']);
    reopen('A');
  });
  it('the price goes down, and desks are added', () => {
    expect(setLine('A', 1, { price: 2 })).toEqual(OK);
    add('DESK', 50, 100);
    expect(model.confirm('A')).toEqual(refusedBy(85));
  });
  // 7,000.00 − 4,641.73.
  it.each([[2358.27, true], [2358.28, false]])('the oil counts as 4,641.73: %d more', (price, isEnough) => {
    expect(setLine('A', 1, { price: 2 })).toEqual(OK);
    add('DESK', 1, price);
    expect(model.confirm('A').ok).toBe(isEnough);
  });
  it('only a date is changed', () => {
    expect(setLine('A', 1, { due: '2099-01-01' })).toEqual(OK);
    confirm('A');
    expect(isApproved()).toBe(true);
  });
});

it('EX-03-220 half a cent is rounded once', () => {
  holds([['SCREW', 1]]);
  expect(model.money.setCredit('NORTH', { limit: '0.10' })).toEqual(OK);
  approved('A', [['SCREW', 2, { price: 0.117 }]]);
  expect(deliver([['A', 1, 1]])).toEqual(OK);
  expect(figuresOf(billed('A')).total).toBe('0.12');
  reopen('A');
  expect(setLine('A', 1, { price: 0.115 })).toEqual(OK);
  confirm('A');
  expect(isApproved()).toBe(true);
});
