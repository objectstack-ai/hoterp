import type { OrderLine } from './orders.js';
import type { Release } from './reserved.js';

/**
 * What a receipt, a delivery, a return and their reversals change on the order lines: rules 33, 35, 40, 42, 44 and 45 of
 * docs/stages/02/design.md. The source text goes behind `ORDERS`, whose functions it uses. ⛔ Never copy it by hand.
 *
 * **Card 6 writes these functions**, with this signature or with one it says why, and card 9 uses them for returns. Rule 42 itself is
 * `refuseReserved` in `reserved.ts`, also of card 6.
 */
export interface Moving {
  /**
   * Works out the new quantities of the order lines. Lines of one document for the same order line are added up first. Refuses by rule 35 with
   * MORE_THAN_ORDERED, naming the document's line. It writes nothing.
   */
  moveOrderLines(moves: Move[]): Promise<MovedOrderLine[]>;
  /** What of the reservations the document uses up or gives back: rule 44, and rule 42 for a return to a supplier. For `postRows({ releases })`. */
  releasesOf(moved: MovedOrderLine[]): Release[];
  /** Step 5 of the *Order of writes*: writes the order lines. Runs in the `check` of `postRows`. */
  writeOrderLines(object: string, moved: MovedOrderLine[]): Promise<void>;
}

export interface Move {
  /** The number of the document's line, for the refusal. */
  line_number: number;
  order_line: OrderLine;
  /** In the base unit, as whole numbers. A reversal has them below zero. */
  delivered: number;
  returned: number;
  to_replace: number;
}

export interface MovedOrderLine {
  order_line: OrderLine;
  /** The fields to write: the quantities, what is open then, and on a sales order the reservation, cut to what is open. */
  change: Partial<OrderLine>;
}

export const MOVING = `
const moveOrderLines = async (moves) => { throw { code: 'NOT_BUILT_YET' }; };
const releasesOf = (moved) => { throw { code: 'NOT_BUILT_YET' }; };
const writeOrderLines = async (object, moved) => { throw { code: 'NOT_BUILT_YET' }; };
`;
