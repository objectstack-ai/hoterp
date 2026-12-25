import type { ActionContext } from '@objectstack/spec/ui';
import { mayPress, notBuiltYet } from '../not-built-yet.js';

/** What goes to the accounting software, and taking it back: rules 90 to 92 of docs/stages/03/design.md. Card 15 of stage 3 owns this file. */
export const makeExport = async (_input: { through: string; note?: string }, ctx: ActionContext<undefined, { through: string; note?: string }>) => {
  mayPress(ctx, ['erp_enter_money'], 'list');
  notBuiltYet();
};

export const takeExportBack = async (_input: unknown, ctx: ActionContext<'erp_accounting_export'>) => {
  mayPress(ctx, ['erp_manage_money']);
  notBuiltYet();
};
