import type { AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import type { Ctx, Row } from '../context.js';
import { takeDocument } from '../goods/orders.js';
import { pressedBy } from '../pressed.js';
import { byId } from '../records.js';

/**
 * Step 2 of the *Order of writes* in docs/stages/04/design.md: taking a work order, and reading its materials and operations.
 *
 * ```ts
 * …                                                                               // look at the document, to know the balance rows
 * await createMissingBalances(ctx, rows);                                         // before the transaction, and a missing batch as well
 * await ctx.api.transaction(async () => {
 *   if (!(await takeDocument(ctx, 'erp_production_report', id, 'draft', 'posted'))) … // 1. the document's own status
 *   const { order, materials, operations } = await takeWorkOrder(ctx, work_order);  // 2. its work order, as it is now
 *   …                                                                             //    read the document again, check it, decide on the materials
 *   const overtaken = await postRows(ctx, { …, check: async (balances, taken) => { // 3. balances and lock rows, 4. late checks
 *     …                                                                           // 5. materials and operations, then the order; the ledger rows follow
 *   } });
 * }, { require: true });
 * ```
 *
 * Whatever changes a work order without posting takes it with `takeDocument`, on condition of the status it needs. ⛔ Nothing is taken in another order, or two
 * people who work on the same orders and items block each other. Who brings in goods that are for another order takes that too:
 * `takeWorkOrderAndMadeFor` in made-for.ts.
 */

export type WorkOrder = Row & {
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

export type Material = Row & {
  line_number: number;
  item: string;
  /** For as much of the product as the bill makes. */
  base_quantity: number;
  base_unit: string;
  waste_percent: number | null;
  warehouse: string;
  how_taken: 'when_reported' | 'by_hand';
  operation: string | null;
  required_quantity: number;
  issued_quantity: number;
  returned_quantity: number;
  taken_quantity: number;
  owed_quantity: number;
};

export type Operation = Row & {
  operation_number: number;
  name: string;
  work_center: string | null;
  setup_minutes: number | null;
  minutes: number | null;
  reported: boolean;
  /** The inspection plan of its good pieces. */
  plan?: string | null;
  good_quantity: number;
  /** Of the good ones, those that wait for their inspection, and those that were rejected and are not decided about. */
  to_inspect_quantity?: number | null;
  held_quantity?: number | null;
  scrapped_quantity: number;
  minutes_reported: number;
  /** Of an outside operation: *Part 5B* of docs/stages/05/design.md. */
  service?: string | null;
  on_order_quantity?: number | null;
  sent_quantity?: number | null;
};

/** The materials of an order, by line number. */
export const materialsOf = (ctx: Ctx, work_order: string): Promise<Material[]> => ctx.api.object('erp_work_order_material').find({ where: { work_order }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 500 }) as Promise<Material[]>;

/** The operations of an order, by their number. */
export const operationsOf = (ctx: Ctx, work_order: string): Promise<Operation[]> => ctx.api.object('erp_work_order_operation').find({ where: { work_order }, orderBy: [{ field: 'operation_number', order: 'asc' }], limit: 500 }) as Promise<Operation[]>;

/** Refuses with WORK_ORDER_NOT_RELEASED and the reason that goes with the order's state. For a first look before the transaction. */
export const refuseNotReleased = ({ order_number, status, first_released_at }: WorkOrder): void => {
  if (status === 'released') return;
  const reason = status !== 'draft' ? status : first_released_at ? undefined : 'never';
  throw { code: 'WORK_ORDER_NOT_RELEASED', ...(reason ? { reason } : {}), params: { order: order_number } };
};

/**
 * Holds a released work order until the transaction ends, by a write that changes nothing, and answers it with its materials and operations as they are then.
 * Refuses with WORK_ORDER_NOT_RELEASED: rule 107. Everybody else who posts for the order waits.
 */
export const takeWorkOrder = async (ctx: Ctx, id: string): Promise<{ order: WorkOrder; materials: Material[]; operations: Operation[] }> => {
  const held = await takeDocument(ctx, 'erp_work_order', id, 'released', 'released');
  // Read after it is held: somebody may have posted for it, or changed its dates, while this one waited.
  const order = (await ctx.api.object('erp_work_order').findOne({ where: { id } })) as WorkOrder | null;
  if (!order) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (!held) refuseNotReleased(order);
  return { order, materials: await materialsOf(ctx, id), operations: await operationsOf(ctx, id) };
};

/** The id of the order that the button is on, for a caller who may press it: who keeps work orders, or has this other capability. */
export const pressedOn = (ctx: ActionContext<'erp_work_order', unknown>, capability = 'erp_keep_work_orders'): string => {
  pressedBy(ctx, capability);
  return ctx.recordId;
};

export const refuseState = ({ order_number: document, status }: Pick<WorkOrder, 'order_number' | 'status'>, reason?: string): never => {
  const code = { draft: 'WORK_ORDER_IS_DRAFT', released: 'WORK_ORDER_ALREADY_RELEASED', finished: 'WORK_ORDER_IS_FINISHED', cancelled: 'WORK_ORDER_IS_CANCELLED' }[status];
  throw { code, ...(status === 'draft' && reason ? { reason } : {}), params: { document } };
};

/**
 * Step 1: changes the status of the order from the first of these states that it has, or refuses with the state it is in. Answers the order as it is then.
 * With the same status twice it holds the order. `reason` is that of WORK_ORDER_IS_DRAFT.
 */
export const takeOwn = async (ctx: Ctx, id: string, moves: [from: WorkOrder['status'], to: WorkOrder['status']][], reason?: string): Promise<WorkOrder> => {
  for (let tries = 1; ; tries++) {
    let taken = false;
    for (const [from, to] of moves) taken ||= await takeDocument(ctx, 'erp_work_order', id, from, to);
    const order = (await ctx.api.object('erp_work_order').findOne({ where: { id } })) as WorkOrder | null;
    if (!order) throw { code: 'DOCUMENT_NOT_FOUND' };
    if (taken) return order;
    if (!moves.some(([from]) => from === order.status)) refuseState(order, reason);
    // It changed from one of these states to another between two tries.
    if (tries === 100) throw { code: 'DOCUMENT_BUSY', params: { document: order.order_number } };
  }
};

/** Refuses with all that was found: one finding with its reason, several as a list of at most five and how many more there are. Without any it does nothing. */
export const refuseFindings = (code: string, document: string, findings: { reason: string; params: Record<string, string> }[]): void => {
  if (findings.length === 1) throw { code, ...findings[0] };
  if (!findings.length) return;
  const reasons = findings.slice(0, 5);
  if (findings.length > 5) reasons.push({ reason: 'more', params: { count: String(findings.length - 5) } });
  throw { code, reasons, params: { document } };
};

export type Item = AppRecord<'erp_item'>;

/** What the numbers of an order are worked out from: its materials and operations, the items of both and of the product, and their decimals. */
export const everythingOf = async (ctx: Ctx, order: WorkOrder): Promise<{
  order: WorkOrder; materials: Material[]; operations: Operation[]; items: Map<string, Item>; decimals: Map<string, number>;
}> => {
  const materials = await materialsOf(ctx, order.id);
  const items = await byId(ctx, 'erp_item', [order.product, ...materials.map(({ item }) => item)]);
  return { order, materials, operations: await operationsOf(ctx, order.id), items, decimals: new Map([...items].map(([id, { decimals }]) => [id, Number(decimals)])) };
};

/**
 * Deletes the started drafts of an order that is not released any more (rule 108). ⛔ After the transaction that took the order: Report holds its draft first and
 * then the order, so the two would wait for each other.
 */
export const deleteStarted = async (ctx: Ctx, work_order: string): Promise<void> => {
  await ctx.api.object('erp_production_report').delete({ multi: true, where: { work_order, status: 'draft', started_at: { $ne: null } } });
};

/** Number and name, as in '10 Assemble'. */
export const titleOf = ({ operation_number, name }: Pick<Operation, 'operation_number' | 'name'>): string => operation_number + ' ' + name;

/** A few names as one text, and what is left out of a long list as '…'. */
export const listOf = (names: string[]): string => names.slice(0, 10).join(', ') + (names.length > 10 ? ', …' : '');
