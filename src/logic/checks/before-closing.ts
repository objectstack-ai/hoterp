import type { Ctx } from '../context.js';
import type { Organization } from '../exchange-rates.js';
import type { Finding } from '../refusals.js';
import { askForCheck, lastDone, LATE, own, type Check } from './asking.js';

/**
 * Rule 403 of docs/stages/07/design.md: what a closing asks of the check. It goes on when a check was done in the last 24 hours and found nothing that is still open, and otherwise only with *Close anyway*, which keeps what
 * was passed over.
 *
 * PLATFORM-GAP objectstack-ai/objectstack#47087: a hook that refuses a save leaves no write behind. So the closing of stock cannot ask for the check itself, and says that *Check Now* has to be pressed.
 */
const FRESH = 24 * 60 * 60_000;
/** What a closing keeps. */
export interface PassedOver {
  closed_anyway: boolean;
  not_checked: boolean;
  open_differences: number;
}
type Standing = 'fresh' | 'none' | 'waits' | 'failed' | 'late';

/** Whether a check was done in time, and where not, how the newest one stands: there is none to wait for, one waits or runs, or nobody can count on one. */
export const standingOf = async (ctx: Ctx, organization: Organization): Promise<Standing> => {
  if (await lastDone(ctx, organization, { ended_at: { $gt: new Date(Date.now() - FRESH).toISOString() } })) return 'fresh';
  const [newest] = (await ctx.api.object('erp_check').find({ where: own(organization), orderBy: [{ field: 'asked_at', order: 'desc' }], limit: 1 })) as Check[];
  if (!newest) return 'none';
  if (newest.status === 'failed') return 'failed';
  if (newest.status === 'done') return 'none';
  return Date.now() - new Date(newest.asked_at!).getTime() >= LATE ? 'late' : 'waits';
};

/** For *Close Accounts*, before its transaction, which would take the check back with the refusal: asks for one where one is missing. */
export const askBeforeClosing = async (ctx: Ctx, organization: Organization) => {
  if ((await standingOf(ctx, organization)) === 'none') await askForCheck(ctx, { organization, why: 'closing', by: ctx.user?.id ?? null });
};

/** Answers what the closing keeps, or gives `refuse` every reason why it is not made. */
export const passedOver = async (ctx: Ctx, organization: Organization, { of, anyway }: { of: 'stock' | 'accounts'; anyway: boolean }, refuse: (found: Finding[]) => never): Promise<PassedOver> => {
  const standing = await standingOf(ctx, organization);
  // Nobody closes anyway over a check that is about to be done.
  if (standing === 'none' || standing === 'waits') refuse([{ reason: standing === 'none' ? 'check_first' : 'check_waits' }]);
  const not_checked = standing !== 'fresh';
  const open_differences = await ctx.api.object('erp_difference').count({ where: { ...own(organization), status: 'open', ...(of === 'stock' && { whose: 'stock' as const }) } });
  const found: Finding[] = [
    ...(not_checked ? [{ reason: standing === 'failed' ? 'check_failed' : 'check_late' }] : []), ...(open_differences ? [{ reason: 'differences', params: { count: String(open_differences) } }] : []),
  ];
  if (found.length && !anyway) refuse(found);
  return { closed_anyway: found.length > 0, not_checked, open_differences };
};
