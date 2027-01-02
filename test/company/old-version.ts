import { expect } from 'vitest';
import type { Month } from './month';

/**
 * What the published version answers otherwise, and what stands for it until CT-28. This is the one place for that (docs/company-test/design.md, *The update*): the steps know nothing of it. ⛔ An assertion of the
 * story is never left out here only because it fails.
 *
 * It holds for one version. When a newer one is published, the month begins on that without any of this, and this file goes, with its call in update.test.ts.
 */
const HOLDS_FOR = 'v0.4.0';

/** Jobs that it does not have: it checks nothing. */
const NO_JOBS = ['erp_work_on_checks'];
export const jobsOf = (tag: string, jobs: string[]) => (tag === HOLDS_FOR ? jobs.filter((job) => !NO_JOBS.includes(job)) : jobs);

/** The month as the published version can tell it. The records and their names are those of the month itself. */
export const asTold = (month: Month, tag: string): Month => {
  if (tag !== HOLDS_FOR) return month;

  // Its window of *Confirm* does not name the total yet (rule 345 of docs/stages/07/design.md). So Production, who may not read that total, has the button, and it says that the right is missing. Now there is no such button for them.
  const tried: Month['tried'] = async (by, object, action, ...rest) => {
    const answer = await month.tried(by, object, action, ...rest);
    if (by !== 'production' || action !== 'erp_confirm_purchase_order') return answer;
    expect(answer).toMatchObject({ ok: false, status: 403, code: 'PERMISSION_DENIED' });
    return { ...answer, status: 404, code: 'RESOURCE_NOT_FOUND' };
  };
  return Object.assign(Object.create(month) as Month, { tried });
};
