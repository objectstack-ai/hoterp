import type { Row } from '../context.js';
import { fromWhole, whole } from '../quantities.js';

/**
 * *To bill* and *to credit* of a goods line: *Words used here* and rules 51, 58 and 72 of docs/stages/03/design.md.
 *
 * Both stand on the line, because a list compares no two columns. So whatever writes one of the quantities that they come from writes them too: posting and reversing goods, and Confirm, Reopen, Close
 * and Cancel, because *open* follows those.
 */

/** For the line of an order, as it will be. */
export const toBillOn = (line: Omit<Row, 'id'>) => {
  const of = (field: string) => whole(line[field] ?? 0);
  const net = of('delivered_quantity') - of('returned_quantity');
  // Goods that are still to come take the place of those that came back: from a supplier all that is open, to a customer what is to be replaced.
  const coming = 'purchase_order' in line ? of('open_quantity') : Math.min(of('to_replace_quantity'), of('open_quantity'));
  return {
    to_bill_quantity: fromWhole(Math.max(0, net - of('billed_quantity'))),
    to_credit_quantity: fromWhole(Math.max(0, of('billed_quantity') - net - coming)),
  };
};

/** For a *plain line*, with the customer or supplier of its movement for the list. It is to bill only while its movement is posted, is a sale or a purchase, and names one. */
export const plainToBill = (line: Omit<Row, 'id'>, movement: Omit<Row, 'id'>) => {
  const customer = (movement.reason === 'sale' && movement.customer) || null;
  const supplier = (movement.reason === 'purchase' && movement.supplier) || null;
  const left = whole(line.base_quantity ?? 0) - whole(line.billed_quantity ?? 0);
  return { customer, supplier, to_bill_quantity: movement.status === 'posted' && (customer || supplier) ? fromWhole(Math.max(0, left)) : 0 };
};
