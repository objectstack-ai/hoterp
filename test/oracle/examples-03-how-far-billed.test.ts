import { beforeEach, describe, expect, it } from 'vitest';
import { bought, change, confirm, deliver, holds, model, OK, receive, reopen, REPLACED, sendBack, sold } from './bench';
import { beginMoney, billed, credit } from './money-bench';

// The model against EX-03-212 of docs/stages/03/examples.md, which came with the sixth batch of additions, on 27 December: how far an order is
// billed (*Documents* in the design), and points of it that the example does not reach.

beforeEach(beginMoney);

const howFar = (order = 'A') => model.money.howFarBilled(order);
const northGets = (quantity: number, delivered = quantity) => {
  holds([['DESK', quantity]]);
  sold('A', [['DESK', quantity, { price: 180 }]]);
  expect(deliver([['A', 1, delivered]], { id: 'D' })).toEqual(OK);
};

describe('EX-03-212 how far an order is billed', () => {
  it('received in part, closed and reopened', () => {
    bought('A', [['DESK', 100, { price: 11.8 }]]);
    expect(receive([['A', 1, 60]])).toEqual(OK);
    expect(howFar()).toBe('nothing');
    billed('A', { number: 'INV 1', paper: 708 });
    expect(howFar()).toBe('partly');
    expect(model.closeOrder('A')).toEqual(OK);
    expect(howFar()).toBe('all');
    reopen('A');
    expect(howFar()).toBe('partly');
  });
  it('goods that come back for good', () => {
    northGets(10);
    const bill = billed('A');
    expect(howFar()).toBe('all');
    expect(sendBack('D', [[1, 2]])).toEqual(OK);
    expect(howFar()).toBe('all');
    expect(credit(bill, { quantity: 2 })).toEqual(OK);
    expect(howFar()).toBe('all');
  });
  it('closed with nothing received', () => {
    bought('A', [['DESK', 100, { price: 11.8 }]]);
    expect(model.closeOrder('A')).toEqual(OK);
    expect(howFar()).toBe('nothing');
  });
});

describe('beyond the example', () => {
  it('what is to be replaced is still to come, and is billed already', () => {
    northGets(10);
    billed('A');
    expect(sendBack('D', [[1, 2, REPLACED]])).toEqual(OK);
    expect(model.order('A').lines).toMatchObject([{ net: '8', open: '2', billed: '10' }]);
    expect(howFar()).toBe('all');
  });
  it('one line of two, and a line more', () => {
    holds([['DESK', 2], ['SCREW', 5]]);
    sold('A', [['DESK', 2, { price: 180 }], ['SCREW', 5, { price: 1 }]]);
    expect(deliver([['A', 1, 2]])).toEqual(OK);
    const first = billed('A');
    expect(howFar()).toBe('partly');
    expect(deliver([['A', 2, 5]])).toEqual(OK);
    expect(howFar()).toBe('partly');
    billed('A');
    expect(howFar()).toBe('all');
    reopen('A');
    expect(change('A', (lines) => [...lines, { item: 'DESK', quantity: 1, price: 180, warehouse: 'MAIN' }])).toEqual(OK);
    confirm('A');
    expect(howFar()).toBe('partly');
    expect(model.money.reverseBill(first, 'back')).toEqual(OK);
    expect(howFar()).toBe('partly');
  });
  it('a bill that is reversed leaves nothing', () => {
    northGets(1);
    expect(model.money.reverseBill(billed('A'), 'back')).toEqual(OK);
    expect(howFar()).toBe('nothing');
  });
});
