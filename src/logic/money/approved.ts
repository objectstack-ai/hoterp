import { inCoins } from '../amounts.js';
import { rowsOf, type LineHook, type Row } from '../context.js';

/** An approval on a payment or a supplier's bill, and what takes one off before a save: rule 95 of docs/stages/03/design.md. That the amount has become higher is seen after it: approval-of-drafts.ts. */

/** What an approval has written on a document. Without one they are all empty. */
const NOT_APPROVED = { approved_by: null, approved_at: null, approved_amount: null };
export const nothingApproved = (object: string) =>
  (object === 'erp_purchase_bill' ? NOT_APPROVED : { ...NOT_APPROVED, approved_left_over: null, ...(object === 'erp_supplier_payment' ? { approved_hold_at: null } : {}) });
/** Whether somebody has approved the document. */
export const isApproved = ({ approved_amount }: Omit<Row, 'id'>) => approved_amount != null;

/** For the hook of the document, before it is saved by a person: another customer or supplier, currency or kind is not what was approved. */
export const approvalOfOther = (ctx: LineHook, object: string, before: Row | undefined, next: Row | undefined) => {
  if (!before || !next || !isApproved(before)) return;
  const party = object === 'erp_customer_payment' ? 'customer' : 'supplier';
  if ([party, 'currency', 'kind'].some((field) => (next[field] ?? null) !== (before[field] ?? null))) Object.assign(ctx.input, nothingApproved(object));
};
/** For the hook of a line of a payment, before a person saves it: an order that it did not name before, or more for the one that it names. */
export const approvalOfOrders = async (ctx: LineHook, object: string, { line, before, id, byPerson }: { line: Row; before?: Row; id: string; byPerson: boolean }) => {
  if (ctx.event === 'beforeDelete' || !byPerson || !line.order) return;
  const coins = (one: Row) => inCoins(one.amount ?? 0, 'KWD'); // three decimals are the most that a currency has
  if (before && line.order === before.order && coins(line) <= coins(before)) return;
  await rowsOf(ctx, object).update(nothingApproved(object), { multi: true, where: { id, status: 'draft', approved_amount: { $ne: null } } });
};
