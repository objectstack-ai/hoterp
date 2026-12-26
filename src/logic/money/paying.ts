import type { LineHook, Row } from '../context.js';
import type { CUSTOMER_PAYMENT, LineOfDraft, SUPPLIER_PAYMENT } from '../drafts.js';

/** What only payments need as they are saved: rules 62 to 64 of docs/stages/03/design.md. **Card 5 owns this file** and writes the functions. The hooks of both sides already call them. */
type Payment = typeof CUSTOMER_PAYMENT | typeof SUPPLIER_PAYMENT;

/** For the hook of a payment, last. `next` is the payment as it will be, and undefined when it is deleted or an action changes it. */
export const paymentSaved = async (_ctx: LineHook, _payment: Payment, _given: { before: Row | undefined; next: Row | undefined }) => {};
/** For the hook of a line, last. */
export const paymentLineSaved = async (_ctx: LineHook, _payment: Payment, _taken: LineOfDraft) => {};
