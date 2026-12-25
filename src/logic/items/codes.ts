import type { HookContext } from '@objectstack/spec/data';

/** The objects that have a code. */
type Coded = 'erp_item' | 'erp_warehouse' | 'erp_customer' | 'erp_supplier' | 'erp_work_center' | 'erp_equipment';
type Events = 'beforeInsert' | 'beforeUpdate';

/**
 * A code is saved without the spaces around it and in capitals, whoever writes it: a form, an import or the API. So `a-1` and `A-1 `
 * are one code, and the unique index refuses the second even when two people save at the same moment. A code of spaces only is empty,
 * and the platform asks for one. What is not a text at all is left to the platform, which refuses it.
 */
export const codeInCapitals = (ctx: HookContext<Coded, Events>) => {
  if (typeof ctx.input.code === 'string') ctx.input.code = ctx.input.code.trim().toUpperCase();
};

/** The number of a batch is its code. */
export const batchNumberInCapitals = (ctx: HookContext<'erp_batch', Events>) => {
  if (typeof ctx.input.batch_number === 'string') ctx.input.batch_number = ctx.input.batch_number.trim().toUpperCase();
};
