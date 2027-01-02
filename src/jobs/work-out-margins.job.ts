import { defineJob } from '@objectstack/spec';
import { workOutMargins, workOutMarginsAgain } from '../logic/costs/margins.js';

/** Rule 82 of docs/stages/03/design.md. Both may be started at once, and on several servers: one of them works, src/logic/one-server.ts. They begin after the costing job, whose costs they need. */
const margins = { handler: workOutMargins, capabilities: ['api.read' as const, 'api.write' as const, 'api.transaction' as const, 'log' as const], timeoutMs: 600_000 };

export const WorkOutMargins = defineJob({
  ...margins,
  name: 'erp_work_out_margins',
  label: 'Work Out Margins',
  description: 'Works out what was earned on every line that customers were billed, every ten minutes.',
  schedule: { type: 'cron', expression: '3-59/10 * * * *' },
});
export const WorkOutMarginsAgain = defineJob({
  ...margins,
  name: 'erp_work_out_margins_again',
  label: 'Check Margins',
  description: 'Looks once more, every night, at what was billed since a day before.',
  schedule: { type: 'cron', expression: '55 2 * * *' },
  handler: workOutMarginsAgain,
});
