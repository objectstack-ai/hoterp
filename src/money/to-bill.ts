/**
 * *To bill* and *to credit* of a goods line: *Words used here* and rules 51, 58 and 72 of docs/stages/03/design.md. The source text goes behind `QUANTITIES` and is part of `ORDERS`; a body
 * without that takes it alone. ⛔ Never copy it by hand.
 *
 * Both stand on the line, because a list compares no two columns. So whatever writes one of the quantities that they come from writes them too: posting and reversing goods, and Confirm, Reopen, Close
 * and Cancel, because *open* follows those.
 */
export interface ToBill {
  /** For the line of an order, as it will be. */
  toBillOn(line: Record<string, unknown>): { to_bill_quantity: number; to_credit_quantity: number };
  /**
   * For a *plain line*, with the customer or supplier of its movement for the list. It is to bill only while its movement is posted, is a sale or a purchase, and names one.
   */
  plainToBill(line: Record<string, unknown>, movement: Record<string, unknown>): { to_bill_quantity: number; customer: unknown; supplier: unknown };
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
  };
};
const plainToBill = (line, movement) => {
  const customer = (movement.reason === 'sale' && movement.customer) || null;
  const supplier = (movement.reason === 'purchase' && movement.supplier) || null;
  const left = whole(line.base_quantity ?? 0) - whole(line.billed_quantity ?? 0);
  return { customer, supplier, to_bill_quantity: movement.status === 'posted' && (customer || supplier) ? fromWhole(Math.max(0, left)) : 0 };
};
`;
