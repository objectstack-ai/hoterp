import { rowsOf, type Ctx, type Row } from '../context.js';
import { fromWhole, whole } from '../quantities.js';
import type { Material, Operation, WorkOrder } from './work-orders.js';

/**
 * The numbers that a work order, its materials and its operations keep: *Words used here* and rules 105, 111 and 116 of docs/stages/04/design.md. One function works
 * them out, and every action that changes one of them writes what it answers: Release, Reopen, Finish, Cancel, an issue, a return, a report and every
 * reversal. So it is for what an outside operation keeps besides (*Words used here* of docs/stages/05/design.md), which follows *on order* and *sent* too.
 *
 * Quantities go in and come out as the records keep them; inside they are whole numbers, and the products are BigInt (src/logic/quantities.ts).
 *
 * ```ts
 * Object.assign(operation, { good_quantity: … });                // what the document changes, on the records as they were read
 * const numbers = numbersOf({ order, operations, materials, decimals }); // what follows from it
 * await writeNumbers(ctx, id, numbers, { operations: [{ id, good_quantity }], materials: [{ id, taken_quantity }], order: { last_posted_on } });
 * ```
 */

export interface OrderChanges {
  order: Partial<WorkOrder>;
  operations: (Partial<Operation> & { id: string })[];
  materials: (Partial<Material> & { id: string })[];
}

/** product ÷ divisor as a whole number, rounded up to the item's decimals. Both are BigInt. */
const roundedUp = (product: bigint, divisor: bigint, decimals: unknown) => {
  const step = BigInt(10 ** (5 - Number(decimals)));
  const least = divisor * step;
  return Number(((product + least - 1n) / least) * step);
};

interface OfOrder {
  quantity?: unknown;
  bill_makes?: unknown;
}

/** The part of an order that says what is left of it. */
type OfLive = Partial<Pick<WorkOrder, 'quantity' | 'to_make_quantity' | 'first_released_at'>> & { status?: string | null };

/** Rule 105: what a material needs for the quantity of its order, rounded up to the item's decimals. */
export const plannedOf = ({ base_quantity, waste_percent }: Pick<Material, 'base_quantity' | 'waste_percent'>, { quantity, bill_makes }: OfOrder, decimals: unknown): number =>
  fromWhole(roundedUp(BigInt(whole(base_quantity)) * BigInt(whole(quantity)) * BigInt(whole(100) + whole(waste_percent || 0)), BigInt(whole(bill_makes)) * BigInt(whole(100)), decimals));

/** Rule 105: setup and work of an operation, rounded up to whole minutes. */
export const plannedMinutesOf = ({ setup_minutes, minutes }: Pick<Operation, 'setup_minutes' | 'minutes'>, { quantity, bill_makes }: OfOrder): number => {
  const makes = BigInt(whole(bill_makes));
  return fromWhole(roundedUp(BigInt(whole(setup_minutes || 0)) * makes + BigInt(whole(minutes || 0)) * BigInt(whole(quantity)), makes, 0));
};

/** The operations that are reported, in the order in which they are done. */
export const reportedOf = (operations: Operation[]): Operation[] => operations.filter(({ reported }) => reported).sort((a, b) => a.operation_number - b.operation_number);

/** The operation that a material belongs to: its own, or the first reported one (rule 116). Undefined when that is not a reported one. */
export const usedAt = ({ operation }: Material, reported: Operation[]): Operation | undefined => (operation ? reported.find(({ id }) => id === operation) : reported[0]);

type Pieces = Pick<Operation, 'good_quantity' | 'scrapped_quantity'>;
export const processedAt = (operation?: Pieces) => (operation ? whole(operation.good_quantity) + whole(operation.scrapped_quantity) : 0);

/**
 * The good pieces that an operation has passed on, as a whole number: rule 210 of docs/stages/06-quality/design.md. Those that wait for their inspection or are held are not
 * among them, so an operation whose pieces nobody inspects has passed on all its good ones.
 */
export const passedOn = (operation: Pick<Operation, 'good_quantity' | 'to_inspect_quantity' | 'held_quantity'>): number =>
  whole(operation.good_quantity) - whole(operation.to_inspect_quantity || 0) - whole(operation.held_quantity || 0);

/** Pieces that this operation and every later reported one have scrapped; without the first of them when `after` is set. */
export const scrappedFrom = (operation: Operation | undefined, reported: Operation[], after?: boolean) =>
  operation ? reported.slice(reported.indexOf(operation) + (after ? 1 : 0)).reduce((sum, { scrapped_quantity }) => sum + whole(scrapped_quantity), 0) : 0;

/**
 * The second half of rule 115: how many more good pieces an operation may have, as a whole number: *to make*, with what the order may exceed, and what later operations have scrapped,
 * less those it has. Below zero when it has more already.
 */
export const moreGoodAllowed = (operation: Operation, order: Pick<WorkOrder, 'to_make_quantity' | 'may_exceed_percent'>, reported: Operation[], decimals: unknown): number => {
  const step = BigInt(10 ** (5 - Number(decimals)));
  const allowed = (BigInt(whole(order.to_make_quantity)) * BigInt(whole(100) + whole(order.may_exceed_percent || 0))) / BigInt(whole(100));
  return Number((allowed / step) * step) + scrappedFrom(operation, reported, true) - whole(operation.good_quantity);
};

/** required × pieces ÷ to make, rounded up. Nothing was ever required of an order that was never released. */
const forPieces = ({ required_quantity }: Material, { to_make_quantity }: Pick<WorkOrder, 'to_make_quantity'>, pieces: number, decimals: number) => {
  const to_make = BigInt(whole(to_make_quantity));
  return to_make === 0n ? 0 : roundedUp(BigInt(whole(required_quantity)) * BigInt(pieces), to_make, decimals);
};

/**
 * Rule 116: what reports of its operation should have taken of a material by now, *required* × processed ÷ *to make*, rounded up. A whole number, and zero for one
 * that is issued by hand. What is owed is this less what was taken, and what was taken beyond the pieces the other way round.
 */
export const dueOf = (material: Material, order: Pick<WorkOrder, 'to_make_quantity'>, reported: Operation[], decimals: number): number =>
  material.how_taken === 'when_reported' ? forPieces(material, order, processedAt(usedAt(material, reported)), decimals) : 0;

/** What is on order for an outside operation beyond what is left (rule 278 of stage 5), a whole number. Not the same as *left to do*, which is zero while an order is reopened. */
export const notNeededOf = (operation: Operation, order: OfLive, reported: Operation[]): number => {
  const left = !operation.service || ['finished', 'cancelled'].includes(order.status ?? '') ? 0
    : order.first_released_at == null ? whole(order.quantity)
    : Math.max(0, whole(order.to_make_quantity) + scrappedFrom(operation, reported, true) - whole(operation.good_quantity));
  return Math.max(0, whole(operation.on_order_quantity || 0) - left);
};

/** Those of the numbers that the record does not have yet, back as it keeps them, or undefined when it has them all. A yes or no is kept as it is. */
const newOn = (record: Row, numbers: Record<string, number | boolean>): Record<string, number | boolean> | undefined => {
  const changed = Object.entries(numbers).filter(([field, value]) => record[field] == null || (typeof value === 'number' ? whole(record[field]) : record[field]) !== value);
  return changed.length ? Object.fromEntries(changed.map(([field, value]) => [field, typeof value === 'number' ? fromWhole(value) : value])) : undefined;
};

/**
 * What the order, its operations and its materials are to keep, from what was released, reported, issued, returned and taken so far. What is reserved for a material
 * is cut to what is still needed of it (rule 124); whoever uses some of the reservation takes that off first. `order.status` is the one it will have. Answers only the records of which something changes, each with only the fields that do, so that a report writes little.
 */
export const numbersOf = ({ order, operations, materials, decimals }: { order: WorkOrder; operations: Operation[]; materials: Material[]; decimals: Map<string, number> }): OrderChanges => {
  const released = order.status === 'released';
  const live = released || (order.status === 'draft' && order.first_released_at != null);
  const reported = reportedOf(operations);
  const to_make = whole(order.to_make_quantity);
  const made_quantity = reported.length ? passedOn(reported[reported.length - 1]) : 0;
  const changesOf = <Of extends Row>(records: Of[], numbers: (record: Of) => Record<string, number | boolean>) => records.flatMap((record) => {
    const changed = newOn(record, numbers(record));
    return changed ? [{ id: record.id, ...changed } as Partial<Of> & { id: string }] : [];
  });
  const numbersOfMaterial = (material: Material) => {
    const places = decimals.get(material.item)!;
    const [required, issued, returned, taken] = ['required', 'issued', 'returned', 'taken'].map((name) => whole(material[name + '_quantity'] || 0));
    const used_quantity = issued + taken - returned;
    const due = dueOf(material, order, reported, places);
    const by_hand = material.how_taken === 'by_hand';
    const needed = live ? forPieces(material, order, to_make + scrappedFrom(usedAt(material, reported), reported), places) : 0;
    const still_needed_quantity = live ? Math.max(0, needed - (by_hand ? issued - returned : taken)) : 0;
    return {
      used_quantity, still_needed_quantity,
      owed_quantity: live && !by_hand ? Math.max(0, due - taken) : 0,
      more_than_planned_quantity: Math.max(0, used_quantity - required, taken - due),
      ...(whole(material.reserved_quantity || 0) > still_needed_quantity ? { reserved_quantity: still_needed_quantity } : {}),
    };
  };
  const toHandOut = (operation: Operation) => materials.some((material) =>
    material.how_taken === 'by_hand' && usedAt(material, reported) === operation && numbersOfMaterial(material).still_needed_quantity > 0);
  /** Of an outside operation. The first reported one gets materials and no pieces. */
  const outsideNumbers = (operation: Operation, at: number, { ready_quantity, left_to_do_quantity }: { ready_quantity: number; left_to_do_quantity: number }) => {
    // Never below zero, although pieces may have been made here before a supplier got the operation.
    const at_supplier_quantity = Math.max(0, whole(operation.sent_quantity || 0) - processedAt(operation));
    const to_send_quantity = at > 0 ? Math.max(0, ready_quantity - at_supplier_quantity) : 0;
    return {
      at_supplier_quantity, to_send_quantity,
      to_order_quantity: Math.max(0, left_to_do_quantity - whole(operation.on_order_quantity || 0)),
      something_to_send: to_send_quantity > 0 || (released && toHandOut(operation)),
      not_needed_quantity: notNeededOf(operation, order, reported),
    };
  };
  const numbersOfOperation = (operation: Operation) => {
    const at = reported.indexOf(operation);
    if (!released || at < 0) return { ready_quantity: 0, left_to_do_quantity: 0 };
    const left_to_do_quantity = Math.max(0, to_make + scrappedFrom(operation, reported, true) - whole(operation.good_quantity));
    return { left_to_do_quantity, ready_quantity: at === 0 ? left_to_do_quantity : Math.max(0, passedOn(reported[at - 1]) - processedAt(operation)) };
  };
  return {
    order: newOn(order, { made_quantity, open_quantity: live ? Math.max(0, to_make - made_quantity) : 0 }) || {},
    operations: changesOf(operations, (operation) => {
      const numbers = numbersOfOperation(operation);
      if (operation.service) return { ...numbers, ...outsideNumbers(operation, reported.indexOf(operation), numbers) };
      // Done in the house: only what is still on order from before says something, and what was not needed until now.
      return whole(operation.on_order_quantity || 0) || whole(operation.not_needed_quantity || 0) ? { ...numbers, not_needed_quantity: notNeededOf(operation, order, reported) } : numbers;
    }),
    materials: changesOf(materials, numbersOfMaterial),
  };
};

/** Writes these changes, one call for each record, together with others of the same records: materials, then operations, then the order `id`. */
export const writeNumbers = async (ctx: Ctx, id: string, ...changes: Partial<OrderChanges>[]): Promise<void> => {
  for (const [kind, object] of [['materials', 'erp_work_order_material'], ['operations', 'erp_work_order_operation']] as const) {
    const records = new Map<string, Partial<Row> & { id: string }>();
    for (const change of changes.flatMap((all) => all[kind] || [])) records.set(change.id, { ...records.get(change.id), ...change });
    for (const record of records.values()) await rowsOf(ctx, object).update(record);
  }
  const order: Partial<WorkOrder> = Object.assign({}, ...changes.map((all) => all.order || {}));
  if (Object.keys(order).length) await ctx.api.object('erp_work_order').update({ ...order, id });
};
