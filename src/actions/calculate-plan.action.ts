import { defineAction } from '@objectstack/spec/ui';
import { ASK_FOR_RUN } from '../planning/run/asking.js';
import { refusals } from '../posting/refusals.js';

/** Rule 262 of docs/stages/05/design.md: notes the wish. The job that looks every minute works it: src/jobs/work-planning-run.job.ts. */
const calculate = {
  label: 'Calculate',
  icon: 'calculator',
  type: 'script' as const,
  locations: ['list' as const],
  requiredPermissions: ['erp_work_with_plan'],
  description: 'Calculates the plan again with what is entered and posted by now. It begins within a minute and can take some minutes; the plan that stands can be used until then.',
  successMessage: 'The plan is being calculated again. It begins within a minute; the new one is here when its run is done.',
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'PLAN_WAITS_ALREADY'),
  body: {
    language: 'js' as const,
    source: `${ASK_FOR_RUN}
      if (!ctx.user) throw { code: 'DOCUMENT_NOT_FOUND' };
      if (!(ctx.user.systemPermissions ?? []).includes('erp_work_with_plan')) throw { code: 'NOT_ALLOWED' };
      const run = await askForRun(ctx.user.id);
      if (!run) throw { code: 'PLAN_WAITS_ALREADY' };
      return { run: run.run_number };
    `,
    capabilities: ['api.read' as const, 'api.write' as const],
    timeoutMs: 10_000,
  },
};

export const CalculatePlan = defineAction({
  ...calculate,
  name: 'erp_calculate_plan',
  objectName: 'erp_suggestion',
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Asks for the plan to be calculated again: what to order and what to make, and when, for all items that are planned by need. It answers the number of the run and does not wait for it. Look at the planning run to see whether it is done.',
  },
});
/** The same button on the list of the runs. */
export const CalculatePlanAgain = defineAction({ ...calculate, name: 'erp_calculate_plan_again', objectName: 'erp_planning_run' });
