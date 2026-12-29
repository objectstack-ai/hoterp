import { defineJob } from '@objectstack/spec';
import { repairLines } from '../logic/orders/repair-lines.js';

/** After an update from 0.3.0: receipt and delivery lines and production reports get the item, the unit and the product back that a mistake of that version wrote over (#768). It goes through all lines once, in as many runs as that takes. Later runs only say again what it found. */
export const RepairLines = defineJob({
  name: 'erp_repair_lines',
  label: 'Repair Lines of Receipts and Deliveries',
  description: 'After an update from 0.3.0: puts right the item and the unit of receipt and delivery lines and the product of production reports. Its runs then name for 30 days what to compare with the paper.',
  schedule: { type: 'cron', expression: '*/10 * * * *' },
  timeoutMs: 600_000,
  handler: repairLines,
  capabilities: ['api.read', 'api.write'],
});
