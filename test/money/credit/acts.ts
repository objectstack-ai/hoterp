import { goods } from '../../orders/goods/acts';
import { confirming } from '../../orders/confirming/acts';
import { shareOut } from '../../orders/reserving/share-out';
import { returning } from '../../orders/returns/acts';
import { openAccountsOffice } from '../accounts-office';
import { billing } from '../bills/acts';
import { crediting } from '../credits/acts';
import app from '../objectstack.config';
import { till } from '../till';
import { credit } from './credit';

/** In this process, on an empty database: orders, goods, bills and payments, and what is owed for them. */
export const openCredit = async (of: Parameters<typeof openAccountsOffice>[0] = app) => {
  const office = await openAccountsOffice(of);
  const { delivered: _, ...moving } = goods(office);
  const selling = { ...office, ...billing(office), ...moving, ...returning({ ...office, ...moving }) };
  return {
    ...selling, ...confirming(office), ...crediting(selling), ...credit(office), desk: till(office), payables: till(office, 'purchase'),
    shareOut: () => shareOut(office.stack.kernel),
    /** Before every example. The customers and suppliers stay, and have no limit again. */
    async start() {
      await office.empty();
      await office.stack.kernel.getService<any>('objectql').update('erp_customer', { credit_limit: null, on_hold: false }, { where: { id: { $ne: '' } }, multi: true, context: { isSystem: true } });
    },
  };
};
export type CreditOffice = Awaited<ReturnType<typeof openCredit>>;
