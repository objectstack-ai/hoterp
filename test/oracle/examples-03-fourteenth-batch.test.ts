import { beforeEach, describe, expect, it } from 'vitest';
import { bought, countOf, deliver, model, OK, receive, sendBack, sold, T } from './bench';
import { addCost, begin, issued, left, missing, received, setCost } from './cost-bench';

// The model against EX-03-279 of docs/stages/03/examples.md, the fourteenth batch, and what rule 78 says beside it.

const day = (n: number) => ({ date: T(n) });
/** An order for 10 LAMP at 12.50 and its receipt. */
const come = (id: string, n: number) => {
  bought(`${id} order`, [['LAMP', 10, { price: 12.5 }]]);
  expect(receive([[`${id} order`, 1, 10]], { id, ...day(n) })).toEqual(OK);
};
const back = (id: string, n: number) => expect(sendBack(id, [[1, 10]], { id: `${id} back`, ...day(n) })).toEqual(OK);
const reversed = (id: string, n: number) => expect(model.reverseDocument(id, `${id} reversed`, day(n))).toMatchObject(OK);
/** A count finds 3. */
const found = () => {
  expect(countOf('LAMP', 3)).toEqual(OK);
  expect(left('LAMP')).toEqual({ quantity: '3', value: '0' });
};

beforeEach(() => {
  begin();
  expect(model.saveItem({ code: 'LAMP', unit: 'piece', decimals: 0 })).toEqual(OK);
});

describe('EX-03-279 found after everything was sent back', () => {
  it.each<[string, () => void]>([
    ['sent back', () => back('R', -2)],
    ['reversed', () => reversed('R', -2)],
    ['received and sent back once more', () => {
      back('R', -2);
      come('Q', -1);
      back('Q', -1);
    }],
  ])('%s: listed until a cost is set', (_, undo) => {
    come('R', -3);
    undo();
    found();
    const [{ document, line }] = model.costs.missing();
    expect(missing()).toEqual(['LAMP']);
    expect(setCost('C', document, 12.5, { line })).toEqual(OK);
    expect(left('LAMP')).toEqual({ quantity: '3', value: '37.5' });
    expect(missing()).toEqual([]);
  });
  it('free of charge: 0.00 is what they cost', () => {
    received('R', [['LAMP', 10, 0]], day(-3));
    issued('X', [['LAMP', 10]], { ...day(-2), reason: 'sale' });
    found();
    expect(missing()).toEqual([]);
  });
});

describe('what tells a cost (rule 78)', () => {
  it('goods of an earlier receipt do, also when all of them are gone', () => {
    received('F', [['LAMP', 1, 0]], day(-5));
    issued('X', [['LAMP', 1]], day(-4));
    come('R', -3);
    back('R', -2);
    found();
    expect(missing()).toEqual([]);
  });
  it('an average of goods that tell none is one more of them, while they are still there', () => {
    come('R', -3);
    expect(countOf('LAMP', 12)).toEqual(OK);
    reversed('R', 0);
    expect(left('LAMP')).toEqual({ quantity: '2', value: '0' });
    expect(missing()).toEqual(['LAMP']);
  });
  it('goods that came back on a later day tell none when they told none as they left', () => {
    come('R', -5);
    sold('S', [['LAMP', 3, { price: 20 }]]);
    expect(deliver([['S', 1, 3]], { id: 'D', ...day(-4) })).toEqual(OK);
    expect(sendBack('D', [[1, 3]], day(-3))).toEqual(OK);
    reversed('R', -2);
    found();
    expect(missing()).toEqual(['LAMP']);
  });
  it('and so does an issue that was reversed on a later day', () => {
    come('R', -5);
    issued('X', [['LAMP', 3]], day(-4));
    expect(model.reverse('X', 'X reversed', day(-3))).toMatchObject(OK);
    reversed('R', -2);
    found();
    expect(missing()).toEqual(['LAMP']);
  });
  it('a cost that was added to goods that are gone tells none of those that are found', () => {
    come('R', -3);
    expect(addCost('F', ['R'], { amount: 30, ...day(-3) })).toEqual(OK);
    back('R', -2);
    found();
    expect(missing()).toEqual(['LAMP']);
  });
  it('a receipt with a cost beside them tells one', () => {
    come('R', -5);
    received('F', [['LAMP', 1, 0]], day(-4));
    reversed('R', -3);
    issued('X', [['LAMP', 1]], day(-2));
    found();
    expect(missing()).toEqual([]);
  });
});
