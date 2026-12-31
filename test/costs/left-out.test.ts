import { describe, expect, it } from 'vitest';
import type { Moved } from '../../src/logic/costs/average-days';
import { withoutThese } from '../../src/logic/costs/left-out';

/** Rule 130 of docs/stages/04/design.md: 5 pieces are left out that came in on day 1. */
const left = (moved: Partial<Moved>[], start = 10n) =>
  Object.fromEntries(withoutThese(moved.map((one, at) => ({ id: `${at}`, day: '1', quantity: 0n, reverses: null, returns: null, listed: 'never' as const, ...one })), [{ day: '1', quantity: 5n }], '1', start).map(({ id, quantity }) => [id, Number(quantity)]));

describe('What moved of an item, without some goods that came in', () => {
  it('stays as it is while there is enough', () => {
    expect(left([{ quantity: -4n }, { quantity: -6n }])).toEqual({ 0: -4, 1: -6 });
  });
  it('is less in the line of the day that was posted last', () => {
    expect(left([{ quantity: -8n }, { quantity: -4n }])).toEqual({ 0: -8, 1: -2 });
    expect(left([{ quantity: -10n }, { quantity: -3n }, { day: '2', quantity: -1n }])).toEqual({ 0: -10 });
    // More than what is left out never is: that much was short.
    expect(left([{ quantity: -17n }])).toEqual({ 0: -12 });
  });
  it('is less in the last of several lines that one row stands for', () => {
    const [row] = withoutThese([{ id: 'sold', day: '1', quantity: -14n, each: [5n, 4n, 3n, 2n], reverses: null, returns: null, listed: 'never' }], [{ day: '1', quantity: 5n }], '1', 10n);
    expect(row).toMatchObject({ quantity: -10n, each: [5n, 4n, 1n, 0n] });
  });
  it('is not less in a line that was undone on its day', () => {
    expect(left([{ quantity: -12n }, { quantity: -3n }, { quantity: 3n, reverses: '1' }])).toEqual({ 0: -10, 1: -3, 2: 3 });
    expect(left([{ quantity: -12n, made_for: 'A' }, { quantity: -3n, made_for: 'A' }, { quantity: 2n, made_for: 'A' }])).toEqual({ 0: -10, 1: -2, 2: 2 });
  });
  it('comes back after everything else that the line had taken', () => {
    expect(left([{ quantity: -12n }, { day: '2', quantity: 12n, reverses: '0' }, { day: '3', quantity: -11n }])).toEqual({ 0: -10, 1: 10, 2: -10 });
    expect(left([{ quantity: -12n, made_for: 'A' }, { day: '2', quantity: 9n, made_for: 'A' }, { day: '3', quantity: 3n, made_for: 'A' }])).toEqual({ 0: -10, 1: 9, 2: 1 });
  });
  it('is not of what goes back, on the day on which it came or later', () => {
    expect(left([{ quantity: 2n }, { quantity: -13n }, { quantity: -1n, returns: '0' }])).toEqual({ 0: 2, 1: -11, 2: -1 });
    expect(left([{ quantity: 7n }, { day: '2', quantity: -17n }, { day: '2', quantity: -1n, returns: '0' }])).toEqual({ 0: 7, 1: -16, 2: -1 });
    expect(left([{ quantity: 7n }, { day: '2', quantity: -12n }, { day: '2', quantity: -7n, reverses: '0' }])).toEqual({ 0: 7, 1: -10, 2: -7 });
    // Where fewer are there, it has those.
    expect(left([{ quantity: 10n }, { quantity: -12n }, { day: '2', quantity: -10n, returns: '0' }])).toEqual({ 0: 10, 1: -12, 2: -8 });
  });
  it('is all that goes back of the goods that are left out', () => {
    expect(left([{ quantity: -5n, reverses: 'left out' }, { quantity: -10n }])).toEqual({ 1: -10 });
    expect(left([{ quantity: -4n }, { quantity: -5n, reverses: 'left out' }])).toEqual({ 0: -4 });
    // Where fewer of them are there, the rest stays with the line: 3 of the 5 had left.
    expect(left([{ quantity: -13n }, { day: '2', quantity: 10n }, { day: '2', quantity: -5n, reverses: 'left out' }])).toEqual({ 0: -10, 1: 10, 2: -3 });
    // None are there any more: what a customer had brought back of them left again, and the return is reversed.
    const none = [
      { quantity: -15n }, { day: '2', quantity: 15n, returns: '0' }, { day: '3', quantity: -15n }, { day: '4', quantity: 20n }, { day: '4', quantity: -15n, reverses: '1' }, { day: '5', quantity: -5n, reverses: 'left out' },
    ];
    expect(left(none)['5']).toBe(-5);
  });
  it('goes away again with a return that is reversed, and comes back with the next', () => {
    const lines = [{ quantity: -12n }, { day: '2', quantity: 12n, returns: '0' }, { day: '3', quantity: -12n, reverses: '1' }, { day: '4', quantity: 11n, returns: '0' }];
    expect(left(lines)).toEqual({ 0: -10, 1: 10, 2: -10, 3: 10 });
  });
});
