import { defineJob } from '@objectstack/spec';
import { askAtNight, workOnChecks } from '../logic/checks/working.js';

/** Rule 402 of docs/stages/07/design.md: a schedule has one fixed time zone, so this looks every ten minutes whether it has struck three where the company is. */
export const AskForCheckAtNight = defineJob({
  name: 'erp_ask_for_check_at_night',
  label: 'Ask for the Check of the Night',
  description: 'Asks for a check of what is kept every night at three.',
  schedule: { type: 'cron', expression: '*/10 * * * *' },
  timeoutMs: 60_000,
  handler: askAtNight,
  capabilities: ['api.read', 'api.write', 'log'],
});
/** Rules 401 to 405: looks every minute for a check, whoever asked for it, and works it. Its time is the longest that a job can have, and as long as a check may be silent. */
export const WorkOnChecks = defineJob({
  name: 'erp_work_on_checks',
  label: 'Check What Is Kept',
  description: 'Looks every minute for a check that waits or was given up, and compares every number that is kept with the ledgers and documents.',
  schedule: { type: 'cron', expression: '* * * * *' },
  timeoutMs: 600_000,
  handler: workOnChecks,
  capabilities: ['api.read', 'api.write', 'api.transaction', 'log'],
});
