import { describe, expect, it } from 'vitest';
import { newTurns, turnsOf } from '../../src/logic/costs/order-levels';

/** Orders in the order of their first Release: `X<Y` makes X of Y. */
const turns = (...orders: string[]) => [...turnsOf(orders.map((order) => {
  const [product, items] = order.replace(/\d$/, '').split('<');
  return { id: order, product, items: items.split('+') };
}))].map(({ id }) => id);

describe('the turns of orders that go round in a circle (rule 130)', () => {
  it('the one released first comes first, and the others follow as if it were not there', () => {
    expect(turns('A<B', 'B<C', 'C<A')).toEqual(['A<B', 'C<A', 'B<C']);
    expect(turns('B<C', 'C<A', 'A<B')).toEqual(['B<C', 'A<B', 'C<A']);
  });
  it('rework of one item goes by the first Release', () => {
    expect(turns('A<A1', 'A<A2', 'A<A3')).toEqual(['A<A1', 'A<A2', 'A<A3']);
  });
  it('an order outside the circle comes before what uses its product', () => {
    expect(turns('C<A', 'A<B1', 'B<A', 'A<B2')).toEqual(['A<B1', 'B<A', 'A<B2', 'C<A']);
    expect(turns('A<A', 'A<X')).toEqual(['A<X', 'A<A']);
  });
  it('an order that was not let in is a mistake, and is not looked for without end', () => {
    expect(() => newTurns([['A']], new Set()).first(new Set(['A<A']))).toThrow('None of these orders takes a turn: A<A');
  });
});
