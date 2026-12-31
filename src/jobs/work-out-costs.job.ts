import { defineJob } from '@objectstack/spec';
import { workOutCosts, workOutCostsAgain } from '../logic/costs/costing.js';

/** Rule 80 of docs/stages/03/design.md. Both may be started at once, and on several servers: one of them works, src/logic/one-server.ts. */
const costs = { handler: workOutCosts, capabilities: ['api.read' as const, 'api.write' as const, 'api.transaction' as const, 'log' as const], timeoutMs: 600_000 };

export const WorkOutCosts = defineJob({
  ...costs,
  name: 'erp_work_out_costs',
  label: 'Work Out Costs',
  description: 'Works out what every item costs that something was posted about, every ten minutes.',
  schedule: { type: 'cron', expression: '*/10 * * * *' },
});
export const WorkOutCostsAgain = defineJob({
  ...costs,
  name: 'erp_work_out_costs_again',
  label: 'Check Costs',
  description: 'Works out once more, every night, what every item costs that something was posted about since a day before.',
  schedule: { type: 'cron', expression: '35 2 * * *' },
  handler: workOutCostsAgain,
});
