import type { AppRecord, HookContext } from '@objectstack/spec/data';
import type { Ctx, LineHook, Row } from '../context.js';
import type { LineOfDraft } from '../drafts.js';
import type { AnyOrder, OrderLine } from '../goods/orders.js';
import type { Operation } from '../production/work-orders.js';

/**
 * Rules 272, 273, 278 and 279 of docs/stages/05/design.md: ordering outside work. **Card 7 of stage 5 owns this file.** Its functions do nothing yet, and each is called
 * already from where it belongs. What a function refuses with goes on the list for it in src/outside/ordering.ts, which its callers declare.
 *
 * *Order of writes*: purchase orders, purchase requests, sales orders, and then the work orders, those of one kind by id, sorted in the program.
 */

/** What `takeOutside` answers: the outside operations that lines name, by id, as they are once their work orders are held. */
export interface TakenOutside {
  operations: Map<string, Operation>;
}

/**
 * Rules 272 and 278, for Confirm, Reopen, Close, Cancel and Change Dates of a purchase order: holds the work orders whose operations the lines of these purchase orders
 * name, and answers what the others need. Called when the purchase orders, requests and sales orders are taken.
 */
export const takeOutside = async (_ctx: Ctx, _purchase_orders: string[]): Promise<TakenOutside> => ({ operations: new Map() });

/**
 * Rule 272, for the hook of a purchase order line, right behind `lineOfDraft`: item, unit and warehouse of a line that names an operation, on `line` and `ctx.input`.
 * Until that is written nobody names an operation: nothing would check it, and the line would be counted all the same.
 */
export const outsideOnOrderLine = async (ctx: LineHook, { line, byPerson }: LineOfDraft): Promise<void> => {
  if (byPerson && ctx.event !== 'beforeDelete' && (line.work_order_operation || line.scrapped_is_paid)) throw { code: 'NOT_BUILT_YET' };
};
/** Rule 278, the last step of that hook: *on order* of the operation when a confirmed line is deleted. */
export const outsideOrderLineSaved = async (_ctx: LineHook, _taken: LineOfDraft): Promise<void> => {};

/** Whether the line is one for outside work. It is one of a service and has a warehouse all the same. */
export const forOutside = (_line: OrderLine): boolean => false;

/** What Confirm asks of such a line. `open` is what will be open on it, a whole number. */
export const refuseOutsideLine = async (_ctx: Ctx, _asked: { order: AnyOrder; line: OrderLine; item: AppRecord<'erp_item'>; open: number }, _outside: TakenOutside): Promise<void> => {};

/** Cancel, while a receipt in force names a line for outside work. */
export const refuseReceived = async (_ctx: Ctx, _purchase_order: string): Promise<void> => {};

/**
 * *On order* and *expected on* of these operations, from the purchase order lines as they are written by then, and what `numbersOf` works out from them. Change Dates calls
 * it too, which changes no quantity.
 */
export const writeOnOrder = async (_ctx: Ctx, _outside: TakenOutside): Promise<void> => {};

/** Rule 272, for Copy of a purchase order: the lines that a copy gets, and in `answer` what Copy says of the others, with the outcome `without_outside_work`. */
export const copiedLines = (_original: Row, lines: Row[]): { kept: Row[]; answer: Record<string, unknown> } => ({ kept: lines, answer: {} });

/** Rule 279, for the hooks of a work order and its operations and for *Load Bill of Materials*: before an operation is deleted, or with none named all those of an order. */
export const refuseNamedOperations = async (_ctx: Ctx, _order: Pick<AppRecord<'erp_work_order'>, 'id' | 'order_number'>, _operation?: Row): Promise<void> => {};

/** Rule 278, for Finish and Cancel of a work order: the numbers of purchase orders that have something open for it, sorted. They are named and not changed. */
export const openOutsideOrders = async (_ctx: Ctx, _work_order: string): Promise<string[]> => [];

/** Rule 279, for the hooks in src/hooks/outside-work.hook.ts, before `field` of outside operations is made inactive: a supplier, a work center or a service. */
const refuseUsedOutside = async (_ctx: Ctx, _field: 'supplier' | 'work_center' | 'service'): Promise<void> => {};
export const supplierInactive = (ctx: HookContext<'erp_supplier', 'beforeUpdate'>) => refuseUsedOutside(ctx, 'supplier');
export const workCenterInactive = (ctx: HookContext<'erp_work_center', 'beforeUpdate'>) => refuseUsedOutside(ctx, 'work_center');
export const serviceInactive = (ctx: HookContext<'erp_item', 'beforeUpdate'>) => refuseUsedOutside(ctx, 'service');
