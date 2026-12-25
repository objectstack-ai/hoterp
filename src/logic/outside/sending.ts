import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx, LineHook } from '../context.js';
import type { LineOfDraft } from '../drafts.js';
import type { OrderChanges } from '../production/order-numbers.js';
import type { Item, Material, Operation, WorkOrder } from '../production/work-orders.js';
import type { Finding } from '../refusals.js';

/**
 * Rules 274 and 275 of docs/stages/05/design.md: what goes to a supplier and comes back as it went. **Card 8 of stage 5 owns this file.** Its functions do nothing yet, and
 * each is called already from where it belongs. What a function refuses with goes on the list for it in src/outside/sending.ts, which its callers declare.
 */

/**
 * For the hook of an issue or a return that a person saves, with the `order` it is for: the operation has to be one of that order and an outside one, and the first has no pieces.
 * Until that is written nobody enters an operation or pieces: nothing would check them, and they would be counted as sent afterwards.
 */
export const outsideOnIssue = async (ctx: LineHook, before: any, _order: AppRecord<'erp_work_order'>) => {
  const { work_order_operation, pieces_quantity } = { ...before, ...ctx.input };
  if (work_order_operation || Number(pieces_quantity || 0)) throw { code: 'NOT_BUILT_YET' };
};

/** For the hooks of a line of a bill and of a material: whether a material of this operation is *by hand* when nobody says how. */
export const takenByHand = async (_ctx: Ctx, _object: 'erp_bill_of_materials_operation' | 'erp_work_order_operation', _operation: string | null | undefined): Promise<boolean> => false;

/**
 * Rule 274, in the hook of an operation, behind what makes it an outside one, with `line` as a person saves it and `before` as it was: when a service is named where there was none, its
 * materials that are taken *when reported* are set to *by hand*, but not those that rule 107 keeps. Not for a new operation that comes with its service.
 */
export const serviceNamed = async (_ctx: LineHook, _taken: LineOfDraft, _materials: 'erp_bill_of_materials_line' | 'erp_work_order_material'): Promise<void> => {};

/** For Issue on a work order: whether it hands out this material, or Send does. */
export const issuedHere = (_material: Material, _operations: Operation[]): boolean => true;
/** The others that are still needed, as texts like 'HANGER (20 Coat)'. Issue names them in its answer and in its refusal (rule 112). */
export const goesWithSend = (_materials: Material[], _operations: Operation[], _items: Map<string, Item>): string[] => [];

// For Post and Reverse of issues and returns, and for those of production reports. The work order is held, and `now` has it with its operations.
type Now = { order: WorkOrder; operations: Operation[] };

/** What Post of an issue or a return asks of its pieces. Answers them as a whole number: with some, a document may have no lines. */
export const piecesToMove = async (_ctx: Ctx, _issue: AppRecord<'erp_material_issue'>, _now: Now): Promise<number> => 0;
/** What Reverse of one asks. */
export const refusePiecesBack = async (_ctx: Ctx, _issue: AppRecord<'erp_material_issue'>, _now: Now): Promise<void> => {};
/** Reverse of the report of an operation, for the pieces that were sent for the next one. The counts are already without it. */
export const refuseSentBefore = async (_ctx: Ctx, _report: AppRecord<'erp_production_report'>, _now: Now): Promise<void> => {};
/**
 * What *sent* and *at the supplier since* of the operations become, for `writeNumbers`. Called while the document's status is new and *processed*
 * is on the operations. ⛔ It puts them on the operations of `now` too, because `numbersOf` works out after it what follows from them.
 */
export const sentChanges = async (_ctx: Ctx, _now: Now): Promise<OrderChanges['operations']> => [];

/** For Release: more was sent than the operation before has passed on, as the operations are now. Findings as `outsideFindings` gives them. */
export const sentFindings = (_operations: Operation[], _product: Item): Required<Finding>[] => [];
