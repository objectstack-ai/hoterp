import { describe, expect, it } from 'vitest';
import { answered } from '../../src/logic/planning/accept';

type Ticked = Parameters<typeof answered>[0][number];
type Now = Parameters<typeof answered>[1][number];
const MINIMUM = { opened_by_minimum: true };
/** Quantities in the calculation are whole numbers of the smallest part, 100,000 to the piece. */
const ticked = (name: string, quantity: number, needed_on: string, { opened_by_minimum = false } = {}) => ({ name, needed_on, row: { quantity, opened_by_minimum } }) as unknown as Ticked;
const now = (quantity: number, needed_on: string, { opened_by_minimum = false } = {}) => ({ quantity: quantity * 100_000, needed_on, opened_by_minimum }) as Now;
const yes = (some: Ticked[], out: Now[]) => [...answered(some, out)].map((one) => (one as unknown as { name: string }).name).sort();

/** Rule 264 of docs/stages/05/design.md: which of the ticked suggestions of an item is accepted, by what comes out for it now. The days are those of April 2030, by number. */
describe('which suggestions are accepted when the item is planned again', () => {
  it('one with the same quantity and the same day', () => {
    expect(yes([ticked('a', 5, '05')], [now(5, '05')])).toEqual(['a']);
    expect(yes([ticked('a', 5, '05')], [now(6, '05')])).toEqual([]);
    expect(yes([ticked('a', 5, '05')], [now(5, '06')])).toEqual([]);
    expect(yes([ticked('a', 5, '05')], [])).toEqual([]);
  });

  it('for a minimum on another day too, if both were opened by one', () => {
    expect(yes([ticked('a', 5, '05', MINIMUM)], [now(5, '07', MINIMUM)])).toEqual(['a']);
    expect(yes([ticked('a', 5, '05', MINIMUM)], [now(5, '07')])).toEqual([]);
    expect(yes([ticked('a', 5, '05')], [now(5, '07', MINIMUM)])).toEqual([]);
    expect(yes([ticked('a', 5, '05', MINIMUM)], [now(4, '07', MINIMUM)])).toEqual([]);
  });

  it('none after one that answers for no ticked one', () => {
    expect(yes([ticked('a', 5, '05'), ticked('b', 3, '09')], [now(4, '05'), now(3, '09')])).toEqual([]);
    expect(yes([ticked('a', 5, '05'), ticked('b', 3, '09')], [now(5, '05'), now(4, '07'), now(3, '09')])).toEqual(['a']);
  });

  it('each that comes out answers for one ticked one only', () => {
    expect(yes([ticked('a', 5, '05', MINIMUM), ticked('b', 5, '06', MINIMUM)], [now(5, '06', MINIMUM)])).toHaveLength(1);
  });

  it('as many as possible: one opened by a minimum lets go of what another one needs', () => {
    // What comes out for 05 could answer for both. Only "a" can have the one for 07.
    expect(yes([ticked('a', 5, '04', MINIMUM), ticked('b', 5, '05')], [now(5, '05', MINIMUM), now(5, '07', MINIMUM)])).toEqual(['a', 'b']);
  });
});
