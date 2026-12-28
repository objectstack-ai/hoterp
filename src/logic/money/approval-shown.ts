import type { HookContext } from '@objectstack/spec/data';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { APPROVED_SUPPLIER_PAYMENT } from './approval-of-payments.js';

/**
 * What a draft of a payment to a supplier asks to be approved for, on its page before anybody presses *Approve*: rule 95 of docs/stages/03/design.md. It is worked out as the page is read, because another
 * document may have changed what is left on an order since the draft was saved. ⛔ Nothing is written here: somebody only looks.
 */

/** Of one draft, and nothing when none is needed as things are now. */
const askedOf = async (ctx: Ctx, id: string) => {
  const document = (await rowsOf(ctx, 'erp_supplier_payment').findOne({
    where: { id }, fields: ['id', 'status', 'kind', 'currency', 'amount', 'payment_date', 'organization_id'],
  } as never)) as Row | null;
  if (document?.status !== 'draft') return undefined;
  const { asked } = await APPROVED_SUPPLIER_PAYMENT.read(ctx, document);
  return asked.why?.length ? asked : undefined;
};

/** The payment itself, when it is read alone. */
export const showLeftOver = async (hook: HookContext<'erp_supplier_payment', 'afterFind'>) => {
  const read = hook.result as unknown as Row | Row[] | null;
  if (!read || Array.isArray(read) || read.status !== 'draft') return;
  const asked = await askedOf(hook as unknown as Ctx, read.id);
  if (asked) read.left_over_now = asked.left_over;
};

/** Its lines that name an order. */
export const showAboveOrders = async (hook: HookContext<'erp_supplier_payment_line', 'afterFind'>) => {
  const read = ([hook.result ?? []] as unknown[]).flat() as Row[];
  const payments = [...new Set(read.map(({ supplier_payment }) => (supplier_payment as Row | null)?.id ?? supplier_payment).filter(Boolean))] as string[];
  // The table of one payment. A list of the lines of many has no use for it.
  if (payments.length !== 1) return;
  const asked = await askedOf(hook as unknown as Ctx, payments[0]);
  const lines = new Map((asked?.in_advance ?? []).map((one) => [one.line.id, one]));
  for (const line of read) {
    const its = lines.get(line.id);
    if (its) Object.assign(line, { left_in_advance: its.left, above_order_now: its.above });
  }
};
