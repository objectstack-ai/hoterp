import { CUSTOMER_PAYMENT, type SUPPLIER_PAYMENT } from '../posting/drafts.js';

/**
 * What only payments need as they are saved: rules 62 to 64 of docs/stages/03/design.md. The hooks of both sides have the text already in its place
 * (src/hooks/customer-payment.hook.ts, src/hooks/supplier-payment.hook.ts). ⛔ Never copy it by hand.
 */
type Payment = typeof CUSTOMER_PAYMENT | typeof SUPPLIER_PAYMENT;

/** For the hook of a payment, last: `next` and `before`. A draft that gets another customer or supplier: from then on its lines offer what is open for that one. */
export const paymentSaved = ({ object, field }: Payment) => {
  const party = object === CUSTOMER_PAYMENT.object ? 'customer' : 'supplier';
  return `
      if (before && next && next.${party} !== before.${party}) {
        const Line = ctx.api.object('${object}_line');
        for (const { id: line } of await Line.find({ where: { ${field}: id }, fields: ['id'], orderBy: [{ field: 'id', order: 'asc' }], limit: 5000 })) await Line.update({ id: line, ${party}: next.${party} });
      }
`;
};
