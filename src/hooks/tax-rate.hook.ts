import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { taxRateGiven, taxRateInUse, taxRateMadeInactive } from '../logic/money/tax-rates.js';
import { refusals } from '../posting/refusals.js';

/** What was billed at a percentage stays as it was: `taxRateInUse` says when. */
export const KeepTaxRateInUse = defineHook({
  name: 'erp_tax_rate_in_use',
  label: 'A tax rate that is in use keeps its percentage',
  object: 'erp_tax_rate',
  events: ['beforeUpdate'],
  condition: P`record.percentage != previous.percentage || record.counts_as_cost != previous.counts_as_cost`,
  refusals: refusals('TAX_RATE_IN_USE'),
  runAs: 'system', // whoever keeps tax rates may not read every order
  handler: taxRateInUse,
  capabilities: ['api.read'],
  timeoutMs: 15_000,
});

/** Rule 53: `taxRateMadeInactive`. */
export const KeepTaxRateThatIsNamed = defineHook({
  name: 'erp_tax_rate_named',
  label: 'A tax rate that a customer, a supplier or an item has stays active',
  object: 'erp_tax_rate',
  events: ['beforeUpdate'],
  condition: P`record.active == false && previous.active != false`,
  refusals: refusals('TAX_RATE_NAMED'),
  runAs: 'system',
  handler: taxRateMadeInactive,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 15_000,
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
  handler: taxRateGiven,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 15_000,
});
export const CustomerWithActiveTaxRate = activeRate('erp_customer');
export const SupplierWithActiveTaxRate = activeRate('erp_supplier');
export const ItemWithActiveTaxRate = activeRate('erp_item');
