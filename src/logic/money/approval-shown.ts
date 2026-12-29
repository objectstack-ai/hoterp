import type { HookContext } from '@objectstack/spec/data';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { APPROVED_CUSTOMER_PAYMENT, APPROVED_SUPPLIER_PAYMENT } from './approval-of-payments.js';
import { nobodyAsks, type Approved } from './approval.js';

/**
 * What a draft of a payment asks to be approved for, on its page before anybody presses *Approve*: rule 95 of docs/stages/03/design.md. It is worked out as the page is read, because another
 * document may have changed what is left on an order since the draft was saved. ⛔ Nothing is written here: somebody only looks.
 *
 * ⛔ Not for what the app itself reads (`readByApp`): it reads the payment again and again while its lines are saved, and nobody looks at the numbers then.
 */
const readByApp = ({ session }: Pick<HookContext, 'session'>) => Boolean(session?.isSystem);

/** Of one draft, and nothing when none is needed as things are now. */
const askedOf = async (ctx: Ctx, of: Approved, id: string) => {
  const document = (await rowsOf(ctx, of.object).findOne({
    where: { id }, fields: ['id', 'status', 'kind', 'currency', 'amount', 'payment_date', 'organization_id', ...(of.object === 'erp_supplier_payment' ? ['supplier'] : [])],
  } as never)) as Row | null;
  // Nobody asks: the lines, of which there may be hundreds, are not read.
  if (document?.status !== 'draft' || (await nobodyAsks(ctx, of, document))) return undefined;
  const { asked } = await of.read(ctx, document);
  return asked.why?.length ? asked : undefined;
};

/** The payment itself, when it is the only one read. */
const showLeftOver = async (hook: Ctx & Pick<HookContext, 'session'> & { result?: unknown }, of: Approved) => {
  if (readByApp(hook)) return;
  // After a save the page reads its record as a list of one.
  const [read, ...others] = [hook.result ?? []].flat() as Row[];
  if (!read || others.length || read.status !== 'draft') return;
  const asked = await askedOf(hook, of, read.id);
  if (asked?.left_over !== undefined) read.left_over_now = asked.left_over;
  if (asked?.held) read.payments_held_because = asked.held.why;
};
export const showLeftOverOfCustomerPayment = (hook: HookContext<'erp_customer_payment', 'afterFind'>) => showLeftOver(hook as unknown as Ctx & Pick<HookContext, 'session'>, APPROVED_CUSTOMER_PAYMENT);
export const showLeftOverOfSupplierPayment = (hook: HookContext<'erp_supplier_payment', 'afterFind'>) => showLeftOver(hook as unknown as Ctx & Pick<HookContext, 'session'>, APPROVED_SUPPLIER_PAYMENT);

/** The lines of a payment to a supplier that name an order. */
export const showAboveOrders = async (hook: HookContext<'erp_supplier_payment_line', 'afterFind'>) => {
  if (readByApp(hook)) return;
  const read = ([hook.result ?? []] as unknown[]).flat() as Row[];
  const payments = [...new Set(read.map(({ supplier_payment }) => (supplier_payment as Row | null)?.id ?? supplier_payment).filter(Boolean))] as string[];
  // The table of one payment. A list of the lines of many has no use for it.
  if (payments.length !== 1) return;
  const asked = await askedOf(hook as unknown as Ctx, APPROVED_SUPPLIER_PAYMENT, payments[0]);
  const lines = new Map((asked?.in_advance ?? []).map((one) => [one.line.id, one]));
  for (const line of read) {
    const its = lines.get(line.id);
    if (its) Object.assign(line, { left_in_advance: its.left, above_order_now: its.above });
  }
};
