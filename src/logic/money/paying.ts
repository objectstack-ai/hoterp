import { rowsOf, type LineHook, type Row } from '../context.js';
import { CUSTOMER_PAYMENT, type LineOfDraft, type SUPPLIER_PAYMENT } from '../drafts.js';
import { refuseDecimals } from './amounts.js';

/** What only payments need as they are saved: rules 62 to 64 of docs/stages/03/design.md. The hooks of both sides call it (payments-as-saved.ts). */
type Payment = typeof CUSTOMER_PAYMENT | typeof SUPPLIER_PAYMENT;

/**
 * For the hook of a payment, last. `next` is the payment as it will be, and undefined when it is deleted or an action changes it. Refuses an amount with too many decimals, also in a file that is
 * imported. A draft that gets another customer or supplier: from then on its lines offer what is open for that one.
 */
export const paymentSaved = async (ctx: LineHook, { object, field }: Payment, { before, next }: { before: Row | undefined; next: Row | undefined }) => {
  if (!next) return;
  refuseDecimals(next.amount, next.currency);
  if (ctx.input.account_currency) refuseDecimals(next.account_amount, ctx.input.account_currency);
  const party = object === CUSTOMER_PAYMENT.object ? 'customer' : 'supplier';
  if (!before || next[party] === before[party]) return;
  const Line = rowsOf(ctx, `${object}_line`);
  for (const { id } of await Line.find({ where: { [field]: before.id }, fields: ['id'], orderBy: [{ field: 'id', order: 'asc' }], limit: 5000 })) await Line.update({ id, [party]: next[party] });
};

/** For the hook of a line, last. The platform keeps the currency of a payment that has lines. */
export const paymentLineSaved = async (ctx: LineHook, { object }: Payment, { line, id }: LineOfDraft) => {
  const amounts = [line.amount, line.written_off];
  if (ctx.event === 'beforeDelete' || amounts.every((amount) => Number.isInteger(Number(amount ?? 0)))) return;
  const currency = (await rowsOf(ctx, object).findOne({ where: { id } }))?.currency;
  if (currency) for (const amount of amounts) refuseDecimals(amount, currency);
};
