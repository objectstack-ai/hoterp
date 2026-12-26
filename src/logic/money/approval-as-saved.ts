import type { HookContext } from '@objectstack/spec/data';

export const approvalGoes = async (ctx: Pick<HookContext, 'input'>) => {
  Object.assign(ctx.input, { credit_approved_total: null, credit_approved_by: null, credit_approved_at: null });
};
