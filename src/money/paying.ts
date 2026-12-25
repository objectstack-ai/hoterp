import { CUSTOMER_PAYMENT, type SUPPLIER_PAYMENT } from '../posting/drafts.js';
import { DECIMALS_OF } from '../posting/pricing.js';
import { AMOUNTS, TYPED_AMOUNTS } from './amounts.js';

/**
 * What only payments need as they are saved: rules 62 to 64 of docs/stages/03/design.md. The hooks of both sides have the text already in its place
 * (src/hooks/customer-payment.hook.ts, src/hooks/supplier-payment.hook.ts). ⛔ Never copy it by hand.
 */
type Payment = typeof CUSTOMER_PAYMENT | typeof SUPPLIER_PAYMENT;
const TYPED = `${DECIMALS_OF}${AMOUNTS}${TYPED_AMOUNTS}`;

/** For the hook of a payment, last: `next` and `before`. Refuses an amount with too many decimals, also in a file that is imported. A draft that gets another customer or supplier: from then on its lines offer what is open for that one. */
export const paymentSaved = ({ object, field }: Payment) => {
  const party = object === CUSTOMER_PAYMENT.object ? 'customer' : 'supplier';
  return `${TYPED}
      if (next) {
        refuseDecimals(next.amount, next.currency);
        if (ctx.input.account_currency) refuseDecimals(next.account_amount, ctx.input.account_currency);
      }
      if (before && next && next.${party} !== before.${party}) {
        const Line = ctx.api.object('${object}_line');
        for (const { id: line } of await Line.find({ where: { ${field}: id }, fields: ['id'], orderBy: [{ field: 'id', order: 'asc' }], limit: 5000 })) await Line.update({ id: line, ${party}: next.${party} });
      }
`;
};

/** For the hook of a payment's line, last: `line` and `id`. The platform keeps the currency of a payment that has lines. */
export const paymentLineSaved = ({ object }: Payment) => `${TYPED}
      if (ctx.event !== 'beforeDelete' && [line.amount, line.written_off].some((amount) => !Number.isInteger(Number(amount ?? 0)))) {
        const currency = (await ctx.api.object('${object}').findOne({ where: { id } }))?.currency;
        if (currency) for (const amount of [line.amount, line.written_off]) refuseDecimals(amount, currency);
      }
`;
