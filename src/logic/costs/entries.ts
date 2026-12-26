import type { ActionContext } from '@objectstack/spec/ui';
import { mayPress, notBuiltYet } from '../not-built-yet.js';

/** Posting and reversing a cost entry: rules 75 and 76 of docs/stages/03/design.md. Card 12 of stage 3 owns this file. Who may post one depends on its kind, so Post asks for either and looks then. */
export const postCostEntry = async (_input: unknown, ctx: ActionContext<'erp_cost_entry'>) => {
  mayPress(ctx, ['erp_enter_money', 'erp_set_costs']);
  if (!(ctx.user!.systemPermissions ?? []).includes(ctx.record.kind === 'set_cost' ? 'erp_set_costs' : 'erp_enter_money')) throw { code: 'NOT_ALLOWED' };
  notBuiltYet();
};

export const reverseCostEntry = async (_input: { entry_date?: string }, ctx: ActionContext<'erp_cost_entry', { entry_date?: string }>) => {
  mayPress(ctx, ['erp_manage_money']);
  notBuiltYet();
};
