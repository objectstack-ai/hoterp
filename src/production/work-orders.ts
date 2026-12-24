import type { RefusalCode } from '../posting/refusals.js';

/**
 * Step 2 of the *Order of writes* in docs/stages/04/design.md: taking a work order, and reading its materials and operations. The source text goes behind the
 * posting routine and `ORDERS` (src/posting/orders.ts), whose functions it uses, in front of the action's own source. ⛔ Never copy it by hand.
 *
 * ```ts
 * body: postingBody(ORDERS + WORK_ORDERS + ORDER_NUMBERS + REPORT_TAKES + `
 *   …                                                                          // look at the document, to know the balance rows
 *   await createMissingBalances(rows);                                         // before the transaction, and a missing batch as well
 *   await ctx.api.transaction(async () => {
 *     if (!(await takeDocument('erp_production_report', id, 'draft', 'posted'))) … // 1. the document's own status
 *     const { order, materials, operations } = await takeWorkOrder(work_order);  // 2. its work order, as it is now
 *     …                                                                        //    read the document again, check it, decide on the materials
 *     const overtaken = await postRows({ …, check: async (balances, taken) => { // 3. balances and lock rows, 4. late checks
 *       …                                                                      // 5. materials and operations, then the order; the ledger rows follow
 *     } });
 *   }, { require: true });
 * `),
 * ```
 *
 * Whatever changes a work order without posting takes it with `takeDocument`, on condition of the status it needs. ⛔ Nothing is taken in another order, or two
 * people who work on the same orders and items block each other. A sales order or another order's material (part 4B) comes before the work order.
 */
export interface WorkOrders {
  /**
   * Holds a released work order until the transaction ends, by a write that changes nothing, and answers it with its materials and operations as they are then.
   * Refuses with WORK_ORDER_NOT_RELEASED: rule 107. Everybody else who posts for the order waits.
   */
  takeWorkOrder(id: string): Promise<{ order: WorkOrder; materials: Material[]; operations: Operation[] }>;
  /** Refuses with WORK_ORDER_NOT_RELEASED and the reason that goes with the order's state. For a first look before the transaction. */
  refuseNotReleased(order: WorkOrder): void;
  /** The materials of an order, by line number. */
  materialsOf(id: string): Promise<Material[]>;
  /** The operations of an order, by their number. */
  operationsOf(id: string): Promise<Operation[]>;
}

export type WorkOrder = Record<string, unknown> & {
  id: string;
  order_number: string;
  status: 'draft' | 'released' | 'finished' | 'cancelled';
  revision: number;
  first_released_at: string | null;
  product: string;
  base_unit: string;
  bill_makes: number;
  quantity: number;
  to_make_quantity: number;
  made_quantity: number;
  open_quantity: number;
  may_exceed_percent: number;
  product_warehouse: string | null;
};
export type Material = Record<string, unknown> & {
  id: string;
  line_number: number;
  item: string;
  base_unit: string;
  warehouse: string;
  how_taken: 'when_reported' | 'by_hand';
  operation: string | null;
  required_quantity: number;
  issued_quantity: number;
  returned_quantity: number;
  taken_quantity: number;
  owed_quantity: number;
};
export type Operation = Record<string, unknown> & {
  id: string;
  operation_number: number;
  name: string;
  work_center: string | null;
  reported: boolean;
  good_quantity: number;
  scrapped_quantity: number;
  minutes_reported: number;
};

export const WORK_ORDER_REFUSALS = ['DOCUMENT_NOT_FOUND', 'WORK_ORDER_NOT_RELEASED'] satisfies RefusalCode[];

export const WORK_ORDERS = `
const materialsOf = (work_order) => ctx.api.object('erp_work_order_material').find({ where: { work_order }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 500 });
const operationsOf = (work_order) => ctx.api.object('erp_work_order_operation').find({ where: { work_order }, orderBy: [{ field: 'operation_number', order: 'asc' }], limit: 500 });
const refuseNotReleased = ({ order_number, status, first_released_at }) => {
  if (status === 'released') return;
  const reason = status !== 'draft' ? status : first_released_at ? undefined : 'never';
  throw { code: 'WORK_ORDER_NOT_RELEASED', ...(reason ? { reason } : {}), params: { order: order_number } };
};
const takeWorkOrder = async (id) => {
  const held = await takeDocument('erp_work_order', id, 'released', 'released');
  // Read after it is held: somebody may have posted for it, or changed its dates, while this one waited.
  const order = await ctx.api.object('erp_work_order').findOne({ where: { id } });
  if (!order) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (!held) refuseNotReleased(order);
  return { order, materials: await materialsOf(id), operations: await operationsOf(id) };
};
`;
