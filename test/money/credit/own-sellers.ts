import type { Role } from '../../fixtures/stock-company';
import app from '../objectstack.config';
import { openCredit } from './acts';

type Row = Record<string, any>;
/** What Sales may do, but for something: as a company makes it on the screen. */
const SALES = ((app as Row).permissions as Row[]).find(({ name }) => name === 'erp_sales')!;
const OWN: Record<string, Row> = {
  // Does not see what customers owe.
  own_sales: { systemPermissions: SALES.systemPermissions.filter((may: string) => may !== 'erp_see_credit') },
  // Opens the orders in euros, and no others.
  own_orders: { rowLevelSecurity: [...SALES.rowLevelSecurity, { name: 'own_orders_read', object: 'erp_sales_order', operation: 'select', using: "currency == 'EUR'" }] },
  // Opens no order at all.
  no_orders: { objects: Object.fromEntries(Object.entries(SALES.objects).filter(([name]) => !name.startsWith('erp_sales_order'))) },
};
export const personOf = (set: string) => `${set}@example.com` as Role;

/** `openCredit`, with a person for each of these sets, who holds no other, and for each of `others`. */
export const openWithOwnSellers = async (others: Record<string, Row> = {}) => {
  const own = { ...Object.fromEntries(Object.entries(OWN).map(([name, changed]) => [name, { ...SALES, ...changed }])), ...others };
  const permissions = [...(app as Row).permissions, ...Object.entries(own).map(([name, set]) => ({ ...set, name, label: name, isDefault: false }))];
  const office = await openCredit({ ...(app as Row), permissions } as unknown as Parameters<typeof openCredit>[0]);
  for (const permission_set of Object.keys(own)) {
    const person = personOf(permission_set);
    (office.tokens as Row)[person] = await office.stack.signUp(person);
    const [{ id: user_id }] = await office.rows('sys_user', { email: person });
    await office.stack.seed('sys_user_permission_set', [{ user_id, permission_set }]);
  }
  return office;
};
