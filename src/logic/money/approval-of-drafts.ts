import type { HookContext } from '@objectstack/spec/data';
import { isByPerson, rowsOf, type Ctx, type Row } from '../context.js';
import { APPROVED_PURCHASE_BILL } from './approval-of-bills.js';
import { APPROVED_CUSTOMER_PAYMENT, APPROVED_SUPPLIER_PAYMENT } from './approval-of-payments.js';
import { keepAboveOrders, limitOf, stateOf, type Approved } from './approval.js';
import { isApproved, nothingApproved } from './approved.js';

/**
 * What a draft says of its approval: rule 95 of docs/stages/03/design.md. The hooks of src/hooks/money-approval.hook.ts call it after a save, when all lines of it are there, and so do the buttons that
 * make or fill in a draft.
 */

/** Works out anew what the draft says, and takes an approval off that was for less. Whoever calls it holds the draft. */
export const sayApproval = async (ctx: Ctx, of: Approved, id: string) => {
  const Document = rowsOf(ctx, of.object);
  const document = (await Document.findOne({ where: { id } })) as Row | null;
  if (!document || document.status !== 'draft') return;
  // Nobody asks and the draft says nothing: its lines are not read, because somebody may be saving hundreds of them.
  if (document.approval == null && !isApproved(document) && (await limitOf(ctx, of.asks)) === null) return;
  const { lines, asked } = await of.read(ctx, document);
  const goes = isApproved(document) && asked.amount > Number(document.approved_amount) ? nothingApproved(of.object) : {};
  const approval = stateOf({ ...document, ...goes }, asked);
  if (approval !== (document.approval ?? null) || Object.keys(goes).length) await Document.update({ id, approval, ...goes });
  // The hooks that take an approval off run before a save and write the document only.
  if (!isApproved({ ...document, ...goes })) await keepAboveOrders(ctx, of, lines);
};

type After = 'afterInsert' | 'afterUpdate' | 'afterDelete';
type Hook = Pick<HookContext, 'event' | 'result' | 'previous' | 'user' | 'session'> & { referentialCascadeDelete?: unknown; referentialFieldClear?: unknown };
const recordOf = ({ result, previous }: Hook) => ({ ...(previous as object), ...(result as object) }) as Row;
/** After the document itself is saved. What an action writes into one that is there says it by itself. */
const saved = async (ctx: Ctx & Hook, of: Approved) => {
  // A new one that says it already comes from the demo company, before its lines. Nobody else can write that.
  if (ctx.event === 'afterInsert' ? recordOf(ctx).approval == null : isByPerson(ctx)) await sayApproval(ctx, of, recordOf(ctx).id);
};
/** After a person saves or deletes a line or a tax. Of several new lines that come at once, the last says it. */
const lineSaved = async (ctx: Ctx & Hook, of: Approved) => {
  if (!isByPerson(ctx) || ctx.referentialCascadeDelete || ctx.referentialFieldClear) return;
  const line = ctx.event === 'afterDelete' ? (ctx.previous as Row) : recordOf(ctx);
  const id = line[of.field] as string;
  if (ctx.event === 'afterInsert') {
    // On a bill the hook runs only for new lines without goods (src/hooks/money-approval.hook.ts), so the last of those says it.
    const without_goods = of.object === 'erp_purchase_bill' ? { order_line: null, movement_line: null } : {};
    if (await rowsOf(ctx, `${of.object}_line`).findOne({ where: { [of.field]: id, line_number: { $gt: line.line_number }, ...without_goods }, fields: ['id'] })) return;
  }
  await sayApproval(ctx, of, id);
};

export const customerPaymentApproval = (ctx: HookContext<'erp_customer_payment', After>) => saved(ctx as unknown as Ctx & Hook, APPROVED_CUSTOMER_PAYMENT);
export const supplierPaymentApproval = (ctx: HookContext<'erp_supplier_payment', After>) => saved(ctx as unknown as Ctx & Hook, APPROVED_SUPPLIER_PAYMENT);
export const purchaseBillApproval = (ctx: HookContext<'erp_purchase_bill', After>) => saved(ctx as unknown as Ctx & Hook, APPROVED_PURCHASE_BILL);
export const customerPaymentLineApproval = (ctx: HookContext<'erp_customer_payment_line', After>) => lineSaved(ctx as unknown as Ctx & Hook, APPROVED_CUSTOMER_PAYMENT);
export const supplierPaymentLineApproval = (ctx: HookContext<'erp_supplier_payment_line', After>) => lineSaved(ctx as unknown as Ctx & Hook, APPROVED_SUPPLIER_PAYMENT);
export const purchaseBillLineApproval = (ctx: HookContext<'erp_purchase_bill_line' | 'erp_purchase_bill_tax', After>) => lineSaved(ctx as unknown as Ctx & Hook, APPROVED_PURCHASE_BILL);
