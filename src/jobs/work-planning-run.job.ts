import { defineJob } from '@objectstack/spec';
import { workRun } from '../planning/run/run.js';

/**
 * Rule 262 of docs/stages/05/design.md: looks every minute for a run to work, whether somebody has pressed *Calculate* or the night has asked for one. How runs keep out of each other's way:
 * src/planning/run/protocol.ts. Its time is the longest a job can have. It is as long as a run may be silent, because it cannot show that it lives while it writes the plan.
 */
export const WorkPlanningRun = defineJob({
  name: 'erp_work_planning_run',
  label: 'Calculate the Plan',
  description: 'Looks every minute for a planning run that waits or was given up, and works it.',
  schedule: { type: 'cron', expression: '* * * * *' },
  timeoutMs: 600_000,
  body: { language: 'js', source: workRun(), capabilities: ['api.read', 'api.write', 'api.transaction', 'log'], memoryMb: 256 },
});
