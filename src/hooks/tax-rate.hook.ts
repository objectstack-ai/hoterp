import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { refusals } from '../posting/refusals.js';

/**
 * A tax rate keeps its percentage, and whether it counts as cost, once a bill or credit that was posted uses it, also one that was reversed since, or a line of an order that was confirmed. In
 * the same instant somebody may post the first bill that uses it: the design accepts that (docs/stages/03/design.md, *How it is posted*).
 */
const KEEP = `
      const id = ctx.previous.id;
      const refuse = () => { throw { code: 'TAX_RATE_IN_USE', params: { tax_rate: ctx.previous.name } }; };
      for (const object of ['erp_sales_order_line', 'erp_purchase_order_line'])
        if (await ctx.api.object(object).findOne({ where: { tax_rate: id, confirmed: true }, fields: ['id'] })) refuse();
      for (const field of ['sales_bill', 'purchase_bill'])
        for (let rows; !rows || rows.length === 500; ) {
          rows = await ctx.api.object('erp_' + field + '_tax').find({
            where: { tax_rate: id, ...(rows ? { id: { $gt: rows[rows.length - 1].id } } : {}) }, fields: ['id', field], orderBy: [{ field: 'id', order: 'asc' }], limit: 500,
          });
          for (let i = 0; i < rows.length; i += 100) {
            const bills = rows.slice(i, i + 100).map((row) => row[field]);
            if (await ctx.api.object('erp_' + field).findOne({ where: { id: { $in: bills }, status: { $ne: 'draft' } }, fields: ['id'] })) refuse();
          }
        }
`;
export const KeepTaxRateInUse = defineHook({
  name: 'erp_tax_rate_in_use',
  label: 'A tax rate that is in use keeps its percentage',
  object: 'erp_tax_rate',
  events: ['beforeUpdate'],
  condition: P`record.percentage != previous.percentage || record.counts_as_cost != previous.counts_as_cost`,
  refusals: refusals('TAX_RATE_IN_USE'),
  runAs: 'system', // whoever keeps tax rates may not read every order
  body: { language: 'js', source: KEEP, capabilities: ['api.read'], timeoutMs: 15_000 },
});
