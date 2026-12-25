import type { Ctx } from '../context.js';
import { fromWhole } from '../quantities.js';
import { lockStock } from '../stock/posting.js';
import { placesOf, shareFree } from '../stock/reserving.js';
import type { Material, WorkOrder } from './work-orders.js';

/**
 * What is reserved for the materials of a work order: rule 124 of docs/stages/04/design.md. For Release, Reserve and Free Materials.
 */

/**
 * Whether the order takes what is free by itself. An order from before materials were reserved says nothing: one that had been released by then does not, so that
 * the upgrade takes no stock away from anybody, and any other does.
 */
export const reservesWhenReleased = ({ reserve_stock, first_released_at }: Pick<WorkOrder, 'first_released_at'> & { reserve_stock?: string | null }): boolean => (reserve_stock || (first_released_at ? 'by_hand' : 'when_released')) === 'when_released';

/**
 * Step 3 of the *Order of writes*, for an order that is held: locks the stock of these materials and gives them what is free, in the order of their lines. They
 * have to be as they will be: cut to what is still needed. `given` is what those cuts give back and nobody has written yet. Answers what is to be written, and
 * leaves it on the materials too.
 */
export const reserveFor = async (ctx: Ctx, materials: Material[], today: string, given: { item: string; warehouse: string; quantity: number }[] = []): Promise<{ id: string; reserved_quantity: number }[]> => {
  await lockStock(ctx, placesOf(materials), today);
  return (await shareFree(ctx, materials, today, given)).map(({ line, reserved }) => {
    line.reserved_quantity = fromWhole(reserved);
    return { id: line.id, reserved_quantity: line.reserved_quantity };
  });
};
