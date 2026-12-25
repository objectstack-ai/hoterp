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
 * people who work on the same orders and items block each other. Who brings in goods that are for another order takes that too: `TAKING_MADE_FOR` in
 * src/production/made-for.ts.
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

/**
 * What every button of a work order does first. It goes behind `WORK_ORDERS` and `ORDER_NUMBERS`. An action body has the system's rights, so it checks for the
 * caller that they may see the order, which the platform read as the caller for `ctx.record`, and what they may do.
 */
export interface WorkOrderButtons {
  /** The id of the order that the button is on, for a caller who may press it: who keeps work orders, or has this other capability. */
  pressedOn(capability?: string): string;
  /**
   * Step 1: changes the status of the order from the first of these states that it has, or refuses with the state it is in. Answers the order as it is then.
   * With the same status twice it holds the order. `reason` is that of WORK_ORDER_IS_DRAFT.
   */
  takeOwn(id: string, moves: [from: WorkOrder['status'], to: WorkOrder['status']][], reason?: string): Promise<WorkOrder>;
  /** Refuses with all that was found: one finding with its reason, several as a list of at most five and how many more there are. Without any it does nothing. */
  refuseFindings(code: RefusalCode, document: string, findings: { reason: string; params: Record<string, string> }[]): void;
  /** What the numbers of an order are worked out from: its materials and operations, the items of both and of the product, and their decimals. */
  everythingOf(order: WorkOrder): Promise<{
    order: WorkOrder; materials: Material[]; operations: Operation[]; items: Map<string, Record<string, unknown>>; decimals: Map<string, number>;
  }>;
  /** YYYY-MM-DD of a date as it is read. */
  dayOnly(date: unknown): string;
  /** Number and name, as in '10 Assemble'. */
  titleOf(operation: Operation): string;
  /**
   * Deletes the started drafts of an order that is not released any more (rule 108). ⛔ After the transaction that took the order: Report holds its draft first and
   * then the order, so the two would wait for each other.
   */
  deleteStarted(id: string): Promise<void>;
  /** A few names as one text, and what is left out of a long list as '…'. */
  listOf(names: string[]): string;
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
export type Operation = Record<string, unknown> & {
  id: string;
  operation_number: number;
  name: string;
  work_center: string | null;
  setup_minutes: number | null;
  minutes: number | null;
  reported: boolean;
  /** The inspection plan of its good pieces. */
  plan: string | null;
  good_quantity: number;
  /** Of the good ones, those that wait for their inspection, and those that were rejected and are not decided about. */
  to_inspect_quantity: number;
  held_quantity: number;
  scrapped_quantity: number;
  minutes_reported: number;
  /** Of an outside operation: *Part 5B* of docs/stages/05/design.md. */
  service?: string | null;
  on_order_quantity?: number;
  sent_quantity?: number;
};

export const WORK_ORDER_REFUSALS = ['DOCUMENT_NOT_FOUND', 'WORK_ORDER_NOT_RELEASED'] satisfies RefusalCode[];
export const WORK_ORDER_BUTTON_REFUSALS = [
  ...WORK_ORDER_REFUSALS,
  'NOT_ALLOWED',
  'DOCUMENT_BUSY',
  'WORK_ORDER_IS_DRAFT',
  'WORK_ORDER_ALREADY_RELEASED',
  'WORK_ORDER_IS_FINISHED',
  'WORK_ORDER_IS_CANCELLED',
] satisfies RefusalCode[];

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

export const WORK_ORDER_BUTTONS = `
const Order = ctx.api.object('erp_work_order');
const pressedOn = (capability = 'erp_keep_work_orders') => {
  if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (!callerMay(capability)) throw { code: 'NOT_ALLOWED' };
  return ctx.recordId;
};
const refuseState = ({ order_number: document, status }, reason) => {
  const code = { draft: 'WORK_ORDER_IS_DRAFT', released: 'WORK_ORDER_ALREADY_RELEASED', finished: 'WORK_ORDER_IS_FINISHED', cancelled: 'WORK_ORDER_IS_CANCELLED' }[status];
  throw { code, ...(status === 'draft' && reason ? { reason } : {}), params: { document } };
};
const takeOwn = async (id, moves, reason) => {
  for (let tries = 1; ; tries++) {
    let taken = false;
    for (const [from, to] of moves) taken ||= await takeDocument('erp_work_order', id, from, to);
    const order = await Order.findOne({ where: { id } });
    if (!order) throw { code: 'DOCUMENT_NOT_FOUND' };
    if (taken) return order;
    if (!moves.some(([from]) => from === order.status)) refuseState(order, reason);
    // It changed from one of these states to another between two tries.
    if (tries === 100) throw { code: 'DOCUMENT_BUSY', params: { document: order.order_number } };
  }
};
const refuseFindings = (code, document, findings) => {
  if (findings.length === 1) throw { code, ...findings[0] };
  if (!findings.length) return;
  const reasons = findings.slice(0, 5);
  if (findings.length > 5) reasons.push({ reason: 'more', params: { count: String(findings.length - 5) } });
  throw { code, reasons, params: { document } };
};
const everythingOf = async (order) => {
  const materials = await materialsOf(order.id);
  const items = await byId('erp_item', [order.product, ...materials.map(({ item }) => item)]);
  return { order, materials, operations: await operationsOf(order.id), items, decimals: new Map([...items].map(([id, { decimals }]) => [id, Number(decimals)])) };
};
const deleteStarted = (work_order) => ctx.api.object('erp_production_report').delete({ multi: true, where: { work_order, status: 'draft', started_at: { $ne: null } } });
const dayOnly = (date) => String(date).slice(0, 10);
const titleOf = ({ operation_number, name }) => operation_number + ' ' + name;
const listOf = (names) => names.slice(0, 10).join(', ') + (names.length > 10 ? ', …' : '');
`;
