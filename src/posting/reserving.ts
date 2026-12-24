import type { Lock, PostingRoutine } from './posting.js';
import type { OrderLine } from './orders.js';

/**
 * Reserving and releasing: rules 41, 43 and 45 of docs/stages/02/design.md. The source text goes behind `ORDERS`, whose functions it uses, in
 * front of Confirm, Reserve, Release and the job of rule 43. ⛔ Never copy it by hand.
 *
 * **Card 5 writes these functions**, with this signature or with one it says why. The callers of card 6 and card 10 rely on it.
 */
export interface Reserving {
  /** The places that a body locks before it reserves for these lines: the item and warehouse of each line of a stock item. For {@link PostingRoutine.lockStock}. */
  placesOf(lines: OrderLine[]): Lock[];
  /**
   * Rule 41: takes for each line, in the order given, what is open and not yet reserved, as far as stock is free, and nothing where free is zero or
   * below. The places are locked. Answers the lines that get more, with their new reservation as a whole number. It writes nothing.
   */
  shareFree(lines: OrderLine[], today: string): Promise<{ line: OrderLine; reserved: number }[]>;
}

export const RESERVING = `
const placesOf = (lines) => { throw { code: 'NOT_BUILT_YET' }; };
const shareFree = async (lines, today) => { throw { code: 'NOT_BUILT_YET' }; };
`;
