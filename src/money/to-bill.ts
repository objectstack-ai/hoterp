/**
 * *To bill* and *to credit* of a goods line: *Words used here* and rules 51, 58 and 72 of docs/stages/03/design.md. The source text goes behind `QUANTITIES` and is part of `ORDERS`; a body
 * without that takes it alone. ⛔ Never copy it by hand.
 *
 * They stand on the line, because a list compares no two columns. So whatever writes one of the quantities that they come from writes them too: posting and reversing goods, and Confirm, Reopen, Close
 * and Cancel, because *open* follows those.
 */
export interface ToBill {
  /** For the line of an order, as it will be. *Billed, not here* (rule 70) is on a purchase order only: all that was billed and has not come, whether it is still open or not. */
  toBillOn(line: Record<string, unknown>): { to_bill_quantity: number; to_credit_quantity: number; not_here_quantity?: number };
  /**
   * For a *plain line*, with the customer or supplier of its movement for the list. It is to bill only while its movement is posted, is a sale or a purchase, and names one.
   */
  plainToBill(line: Record<string, unknown>, movement: Record<string, unknown>): { to_bill_quantity: number; not_here_quantity: number; customer: unknown; supplier: unknown };
}

export const TO_BILL = `
const toBillOn = (line) => {
  const of = (field) => whole(line[field] ?? 0);
  const net = of('delivered_quantity') - of('returned_quantity');
  // Goods that are still to come take the place of those that came back: from a supplier all that is open, to a customer what is to be replaced.
  const coming = 'purchase_order' in line ? of('open_quantity') : Math.min(of('to_replace_quantity'), of('open_quantity'));
  return {
    to_bill_quantity: fromWhole(Math.max(0, net - of('billed_quantity'))),
    to_credit_quantity: fromWhole(Math.max(0, of('billed_quantity') - net - coming)),
    ...('purchase_order' in line ? { not_here_quantity: fromWhole(Math.max(0, of('billed_quantity') - net)) } : {}),
  };
};
const plainToBill = (line, movement) => {
  const customer = (movement.reason === 'sale' && movement.customer) || null;
  const supplier = (movement.reason === 'purchase' && movement.supplier) || null;
  const left = (movement.status === 'posted' ? whole(line.base_quantity ?? 0) : 0) - whole(line.billed_quantity ?? 0);
  return { customer, supplier, to_bill_quantity: customer || supplier ? fromWhole(Math.max(0, left)) : 0, not_here_quantity: supplier ? fromWhole(Math.max(0, -left)) : 0 };
};
`;

export interface LastConfirmed {
  /**
   * The line of an order as it was last confirmed, for whatever makes, checks or credits a bill: with that quantity, unit, price, discount and tax rate, and with `holds`, the base units in one of
   * that unit. Another price or unit that was entered since counts from the next Confirm on, and never if the order is closed without one.
   *
   * A line that was confirmed before HotERP had bills has nothing kept. It is as it says, and `holds` is null when it got another unit since.
   */
  lastConfirmed(line: Record<string, unknown>): Record<string, unknown> & { holds: number | null };
}

/** ⛔ Not a part of `TO_BILL`: who may not see prices is not even shown a button whose text names one, and that text is in every body that moves the goods of an order. */
export const LAST_CONFIRMED = `
const lastConfirmed = (line) => {
  const kept = line.confirmed_quantity != null;
  const as = kept ? { ...line, unit_changed: false, ...Object.fromEntries(['quantity', 'unit', 'price', 'discount', 'tax_rate'].map((field) => [field, line['confirmed_' + field] ?? null])) } : line;
  return { ...as, holds: !as.unit || as.unit === as.base_unit ? 1 : as.unit_changed ? null : Number(as.base_units_per_unit) };
};
`;
