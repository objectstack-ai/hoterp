import config from '../fixtures/config';
import type { Role } from '../fixtures/stock-company';
import type { Costingroom } from './costing-room';

const without = (set: string, name: string) => {
  const one = config.permissions!.find(({ name }) => name === set)!;
  return { ...one, name, label: name, isDefault: false, systemPermissions: one.systemPermissions!.filter((held) => held !== 'erp_see_costs') };
};
/** Sets of a company of its own: Accounts, Accounts manager and Purchasing, but without *See and enter costs*. */
export const WITHOUT_COSTS = { permissions: [...config.permissions!, without('erp_accounts', 'own_accounts'), without('erp_accounts_manager', 'own_manager'), without('erp_purchasing', 'own_purchasing')] } as object;
/** Somebody who holds one of them and nothing else. */
export const holding = async (room: Pick<Costingroom, 'tokens' | 'stack' | 'rows'>, permission_set: 'own_accounts' | 'own_manager' | 'own_purchasing') => {
  const email = `${permission_set}@example.com`;
  (room.tokens as Record<string, unknown>)[email] = await room.stack.signUp(email);
  const [{ id: user_id }] = await room.rows('sys_user', { email });
  await room.stack.seed('sys_user_permission_set', [{ user_id, permission_set }]);
  return email as Role;
};
