import type { ActionContext } from '@objectstack/spec/ui';
import { mayPress, notBuiltYet } from '../not-built-yet.js';

/** Closing the accounts and the month in figures: rules 86 to 89 of docs/stages/03/design.md. Card 14 of stage 3 owns this file. */
export const closeAccounts = async (_input: { closed_through: string; note?: string }, ctx: ActionContext<undefined, { closed_through: string; note?: string }>) => {
  mayPress(ctx, ['erp_manage_money'], 'list');
  notBuiltYet();
};
