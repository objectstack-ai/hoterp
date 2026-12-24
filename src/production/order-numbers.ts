import type { Material, Operation, WorkOrder } from './work-orders.js';

/**
 * The numbers that a work order, its materials and its operations keep: *Words used here* and rules 105 and 111 of docs/stages/04/design.md. One text works
 * them out, and every action that changes one of them writes what it answers: Release, Reopen, Finish, Cancel, an issue, a return, a report and every
 * reversal. The source text goes behind `QUANTITIES` or the posting routine. ⛔ Never copy it by hand.
 *
 * **Card 5 writes these functions**, with this signature or with one it says why. Cards 6 and 7 rely on it. Quantities go in and come out as the records keep
 * them; inside they are whole numbers, and the products are BigInt (src/posting/quantities.ts).
 */
export interface OrderNumbers {
  /** Rule 105: what a material needs for the quantity of its order, rounded up to the item's decimals. */
  plannedOf(material: Pick<Material, 'base_quantity' | 'waste_percent'>, order: Pick<WorkOrder, 'quantity' | 'bill_makes'>, decimals: number): number;
  /** Rule 105: setup and work of an operation, rounded up to whole minutes. */
  plannedMinutesOf(operation: Pick<Operation, 'setup_minutes' | 'minutes'>, order: Pick<WorkOrder, 'quantity' | 'bill_makes'>): number;
  /**
   * What the order, its operations and its materials are to keep, from what was released, reported, issued, returned and taken so far. `order.status` is the one it
   * will have. Answers only the records of which something changes, each with only the fields that do, so that a report writes little.
   */
  numbersOf(now: { order: WorkOrder; operations: Operation[]; materials: Material[]; decimals: Map<string, number> }): {
    order: Partial<WorkOrder>;
    operations: (Partial<Operation> & { id: string })[];
    materials: (Partial<Material> & { id: string })[];
  };
}

export const ORDER_NUMBERS = `
const plannedOf = (material, order, decimals) => { throw { code: 'NOT_BUILT_YET' }; };
const plannedMinutesOf = (operation, order) => { throw { code: 'NOT_BUILT_YET' }; };
const numbersOf = (now) => { throw { code: 'NOT_BUILT_YET' }; };
`;
