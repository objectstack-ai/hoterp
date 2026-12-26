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
        for (const field of ['tax_rate', 'confirmed_tax_rate']) // the second is what an order is billed with that was reopened
          if (await ctx.api.object(object).findOne({ where: { [field]: id, confirmed: true }, fields: ['id'] })) refuse();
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

/** Takes the row of a rate until everything is saved, if it is active. Answers how many it took: one or none. It changes nothing. */
const HOLD = `
      const hold = (id) => ctx.api.object('erp_tax_rate').update({ active: true }, { multi: true, where: { id, active: true } });
`;

/** Rule 53: a rate that is no longer used is given to nobody anew. So it is made inactive only once no customer, supplier or item has it, or their new orders would go on taking it.
 * Both sides write to the row of the rate first, so that of two people at once the second one is told: `HOLD`. */
export const KeepTaxRateThatIsNamed = defineHook({
  name: 'erp_tax_rate_named',
  label: 'A tax rate that a customer, a supplier or an item has stays active',
  object: 'erp_tax_rate',
  events: ['beforeUpdate'],
  condition: P`record.active == false && previous.active != false`,
  refusals: refusals('TAX_RATE_NAMED'),
  runAs: 'system',
  body: {
    language: 'js',
    source: `${HOLD}
      await hold(ctx.previous.id);
      const count = (object) => ctx.api.object(object).count({ where: { tax_rate: ctx.previous.id } });
      const [customers, suppliers, items] = [await count('erp_customer'), await count('erp_supplier'), await count('erp_item')];
      if (customers + suppliers + items > 0)
        throw { code: 'TAX_RATE_NAMED', params: { tax_rate: ctx.previous.name, customers: String(customers), suppliers: String(suppliers), items: String(items) } };
    `,
    capabilities: ['api.read', 'api.write'],
    timeoutMs: 15_000,
  },
});

/** The other side of it: none of them gets a rate that is inactive. */
const activeRate = (object: 'erp_customer' | 'erp_supplier' | 'erp_item') => defineHook({
  name: `${object}_tax_rate`,
  label: 'An inactive tax rate is given to nobody',
  object,
  events: ['beforeInsert', 'beforeUpdate'],
  condition: P`record.tax_rate != null && (previous == null || record.tax_rate != previous.tax_rate)`,
  refusals: refusals('TAX_RATE_INACTIVE'),
  runAs: 'system',
  body: {
    language: 'js',
    source: `${HOLD}
      if (!ctx.input.tax_rate || (await hold(ctx.input.tax_rate)) === 1) return;
      const rate = await ctx.api.object('erp_tax_rate').findOne({ where: { id: ctx.input.tax_rate } });
      if (rate) throw { code: 'TAX_RATE_INACTIVE', params: { tax_rate: rate.name } };
    `,
    capabilities: ['api.read', 'api.write'],
    timeoutMs: 15_000,
  },
});
export const CustomerWithActiveTaxRate = activeRate('erp_customer');
export const SupplierWithActiveTaxRate = activeRate('erp_supplier');
export const ItemWithActiveTaxRate = activeRate('erp_item');
