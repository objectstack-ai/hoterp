import type { CUSTOMER_PAYMENT, SUPPLIER_PAYMENT } from '../posting/drafts.js';

/**
 * What only payments need as they are saved: rules 62 to 64 of docs/stages/03/design.md. **Card 5 owns this file.** The hooks of both sides have the texts already in their place
 * (src/hooks/customer-payment.hook.ts, src/hooks/supplier-payment.hook.ts). ⛔ Never copy them by hand.
 */
type Payment = typeof CUSTOMER_PAYMENT | typeof SUPPLIER_PAYMENT;

/** For the hook of a payment, last: `next` and `before`. */
export const paymentSaved = (_payment: Payment) => '';
/** For the hook of a line, last: `line` and `before`. */
export const paymentLineSaved = (_payment: Payment) => '';
