import type { HookContext } from '@objectstack/spec/data';
import { rowsOf, type Ctx, type LineHook } from '../context.js';

/**
 * A tax rate keeps its percentage, and whether it counts as cost, once a bill or credit that was posted uses it, also one that was reversed since, or a line of an order that was confirmed. In
 * the same instant somebody may post the first bill that uses it: the design accepts that (docs/stages/03/design.md, *How it is posted*).
 */
export const taxRateInUse = async (ctx: HookContext<'erp_tax_rate', 'beforeUpdate'>) => {
  const { id, name } = ctx.previous;
  const refuse = () => { throw { code: 'TAX_RATE_IN_USE', params: { tax_rate: name } }; };
  for (const object of ['erp_sales_order_line', 'erp_purchase_order_line'])
    for (const field of ['tax_rate', 'confirmed_tax_rate']) // the second is what an order is billed with that was reopened
      if (await rowsOf(ctx, object).findOne({ where: { [field]: id, confirmed: true }, fields: ['id'] })) refuse();
  for (const field of ['sales_bill', 'purchase_bill'])
    for (let last = ''; ;) {
      const rows = await rowsOf(ctx, `erp_${field}_tax`).find({ where: { tax_rate: id, id: { $gt: last } }, fields: ['id', field], orderBy: [{ field: 'id', order: 'asc' }], limit: 500 });
      for (let i = 0; i < rows.length; i += 100) {
        const bills = rows.slice(i, i + 100).map((row) => row[field]);
        if (await rowsOf(ctx, `erp_${field}`).findOne({ where: { id: { $in: bills }, status: { $ne: 'draft' } }, fields: ['id'] })) refuse();
      }
      if (rows.length < 500) break;
      last = rows[rows.length - 1].id as string;
    }
};

/** Takes the row of a rate until everything is saved, if it is active. Answers how many it took: one or none. It changes nothing. */
const hold = (ctx: Ctx, id: string) => ctx.api.object('erp_tax_rate').update({ active: true }, { multi: true, where: { id, active: true } });

/**
 * Rule 53: a rate that is no longer used is given to nobody anew. So it is made inactive only once no customer, supplier or item has it, or their new orders would go on taking it.
 * Both sides write to the row of the rate first, so that of two people at once the second one is told: `hold`.
 */
export const taxRateMadeInactive = async (ctx: HookContext<'erp_tax_rate', 'beforeUpdate'>) => {
  const { id, name } = ctx.previous;
  await hold(ctx, id);
  const count = (object: string) => rowsOf(ctx, object).count({ where: { tax_rate: id } });
  const [customers, suppliers, items] = [await count('erp_customer'), await count('erp_supplier'), await count('erp_item')];
  if (customers + suppliers + items > 0)
    throw { code: 'TAX_RATE_NAMED', params: { tax_rate: name, customers: String(customers), suppliers: String(suppliers), items: String(items) } };
};
/** The other side of it, for a customer, a supplier and an item: none of them gets a rate that is inactive. */
export const taxRateGiven = async (ctx: LineHook) => {
  if (!ctx.input.tax_rate || (await hold(ctx, ctx.input.tax_rate)) === 1) return;
  const rate = await ctx.api.object('erp_tax_rate').findOne({ where: { id: ctx.input.tax_rate } });
  if (rate) throw { code: 'TAX_RATE_INACTIVE', params: { tax_rate: rate.name } };
};

/**
 * For the hook of the line of a bill whose rate can be chosen. Whoever has a rate that is inactive by now keeps it. What comes from an order, or from the line that is credited, is taken as it is,
 * so there it is not called.
 */
export const refuseInactiveRate = async (ctx: Ctx, line: { tax_rate?: string | null }, before?: { tax_rate?: string | null } | null) => {
  const chosen = line.tax_rate && line.tax_rate !== before?.tax_rate ? await ctx.api.object('erp_tax_rate').findOne({ where: { id: line.tax_rate } }) : null;
  if (chosen && chosen.active === false) throw { code: 'TAX_RATE_INACTIVE', params: { tax_rate: chosen.name } };
};
