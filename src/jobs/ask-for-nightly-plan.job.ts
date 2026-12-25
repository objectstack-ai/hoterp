import { defineJob } from '@objectstack/spec';
import { ASK_FOR_RUN } from '../planning/run/asking.js';
import { DAYS } from '../posting/days.js';

/**
 * Rule 262 of docs/stages/05/design.md: every night at two o'clock where the company is. A schedule has one fixed time zone, so this looks every ten minutes whether it has struck two there and
 * nobody has asked for a run since. So a night on which the server was down at two is made up for when it starts again. A company that plans nothing by need, and has no results of a run left, is
 * not asked for: every morning it would find a run that failed because no main warehouse is chosen.
 */
export const AskForNightlyPlan = defineJob({
  name: 'erp_ask_for_nightly_plan',
  label: 'Ask for the Plan of the Night',
  description: 'Asks for a new plan every night at two.',
  schedule: { type: 'cron', expression: '*/10 * * * *' },
  timeoutMs: 60_000,
  body: {
    language: 'js',
    source: `${DAYS}${ASK_FOR_RUN}
      const hourOf = (moment) => Number(new Intl.DateTimeFormat('en-US', { timeZone: ctx.timezone, hour: 'numeric', hourCycle: 'h23' }).format(moment));
      const night = (moment) => dayOf(new Date(moment)) + (hourOf(new Date(moment)) >= 2 ? '' : ' before two');
      const moment = new Date();
      if (hourOf(moment) < 2) return;
      const some = async (object, where) => (await ctx.api.object(object).find({ where, fields: ['id'], limit: 1 })).length > 0;
      if (!(await some('erp_item', { planned_by: 'need' })) && !(await some('erp_plan_item', {}))) return;
      const last = await ctx.api.object('erp_planning_run').findOne({ where: { asked_at: { $gt: new Date(moment - 86_400_000).toISOString() } }, orderBy: [{ field: 'asked_at', order: 'desc' }] });
      // One that somebody has asked for after two today is as good.
      if (last && night(last.asked_at) === dayOf(moment)) return;
      await askForRun(null);
    `,
    capabilities: ['api.read', 'api.write'],
    memoryMb: 32,
  },
});
