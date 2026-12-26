import { goods } from '../../orders/goods/acts';
import { returning } from '../../orders/returns/acts';
import { creditingFromSuppliers } from '../credits/supplier-acts';
import { billing } from './acts';
import { billingFromSuppliers, runBillingFromSuppliers } from './supplier-acts';

/** Bills and credits from suppliers with the people who post them at once, for the tests in `test/postgres`. */
export const runSuppliersAtOnce = async () => {
  const running = await runBillingFromSuppliers();
  const moving = goods(running);
  const acts = { ...running, ...moving, ...returning({ ...running, ...moving }), billsAddUp: billing(running).billsAddUp, ...billingFromSuppliers(running) };
  const office = { ...acts, ...creditingFromSuppliers(acts) };
  const [accounts, managers] = [await office.app.users(10, 'erp_accounts'), await office.app.users(2, 'erp_stock_manager')];

  /** An order for so many DESK of which 5 came, and a bill of those 5 with its paper. */
  const drafted = async (quantity = 5) => {
    const order = await office.bought({ lines: [{ item: 'DESK', quantity, price: 100 }] });
    const [line] = order.lines;
    const receipt = await office.came(line, 5);
    return { order, line, receipt, bill: await office.withPaper((await office.made(office.bill(order)))[0]) };
  };
  const close = async () => {
    await office.billsAddUp();
    await office.ordersAddUp();
    await office.close();
  };
  return { office, accounts, managers, drafted, close };
};
