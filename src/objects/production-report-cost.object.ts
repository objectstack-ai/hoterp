import { F } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { atMostFiveDecimals, PRICE } from './quantity.js';

/**
 * The hourly rate of the work center when a report was posted, which part 4C values its minutes at (rule 129). An object of its own, because only who sees
 * costs reads it while *Shop Floor* posts the report. Posting writes it once, and nothing changes it.
 */
export const ProductionReportCost = ObjectSchema.create({
  name: 'erp_production_report_cost',
  label: 'Production Report Cost',
  pluralLabel: 'Production Report Costs',
  description: 'What an hour of work cost when a production report was posted.',
  icon: 'coins',
  color: 'green',
  managedBy: 'append-only',
  sharingModel: 'public_read',
  ownership: 'none',
  enable: { activities: false, feeds: false },
  nameField: 'name',
  highlightFields: ['report', 'hourly_rate'],
  fields: {
    name: { type: 'formula', label: 'Name', returnType: 'text', expression: F`record.report.report_number` },
    report: { type: 'lookup', label: 'Production Report', reference: 'erp_production_report', required: true, deleteBehavior: 'restrict' },
    hourly_rate: { ...PRICE, label: 'Hourly Rate', required: true, requiredPermissions: ['erp_see_costs'] },
  },
  validations: [atMostFiveDecimals('hourly_rate', 'The hourly rate')],
  indexes: [{ fields: ['report'], unique: 'organization' }],
});
