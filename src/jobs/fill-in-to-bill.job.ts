import { defineJob } from '@objectstack/spec';
import { fillInToBill } from '../logic/money/fill-in-to-bill.js';

/** *Upgrading* in docs/stages/03/design.md: what moved before there were bills is *to bill* like everything after it, and what suppliers credited before there was *Credited Short* says how much is left. From the second run on it finds nothing and only asks. */
export const FillInToBill = defineJob({
  name: 'erp_fill_in_to_bill',
  label: 'Fill In What Is to Bill',
  description: 'After an upgrade: works out what is to bill of goods that moved before there were bills, and what suppliers credited short.',
  schedule: { type: 'cron', expression: '*/10 * * * *' },
  timeoutMs: 600_000,
  handler: fillInToBill,
  capabilities: ['api.read', 'api.write'],
});
