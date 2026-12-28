import { defineJob } from '@objectstack/spec';
import { repairLines } from '../logic/orders/repair-lines.js';

/** After an update from 0.3.0: receipt and delivery lines and production reports get the item, the unit and the product back that a mistake of that version wrote over (#768). It works once, and then only asks whether it has. */
export const RepairLines = defineJob({
  name: 'erp_repair_lines',
  label: 'Repair Lines of Receipts and Deliveries',
  description: 'Once after an update from 0.3.0: puts right the item and the unit of receipt and delivery lines and the product of production reports. A run that says degraded names the lines to compare with the paper.',
  schedule: { type: 'cron', expression: '*/10 * * * *' },
  timeoutMs: 600_000,
  handler: repairLines,
  capabilities: ['api.read', 'api.write'],
});
