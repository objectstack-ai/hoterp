import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import type { Organization } from '../exchange-rates.js';

/** Rule 403: a check that has not ended by then is late. Here, because a hook asks for it, and what works through a check is too large for one. */
export const LATE = 2 * 60 * 60_000;

/**
 * Asking for a check: rule 402 of docs/stages/07/design.md. `slot` is 'now' on the one that waits or runs, and empty once it has ended, and it is unique: so there is one at a time for each company.
 */
export type Check = AppRecord<'erp_check'>;
const DAY = 86_400_000;
export const own = (organization: Organization) => (organization ? { organization_id: organization } : {});
export const checkNow = (ctx: Ctx, organization: Organization) => ctx.api.object('erp_check').findOne({ where: { ...own(organization), slot: 'now' } });
/** The last one that ended well, by when it began or ended. */
export const lastDone = async (ctx: Ctx, organization: Organization, where: object = {}) =>
  (await ctx.api.object('erp_check').find({ where: { ...own(organization), status: 'done', ...where }, orderBy: [{ field: 'ended_at', order: 'desc' }], limit: 1 }))[0] as Check | undefined;

/**
 * Notes that everything is to be checked, and answers the check that does it. Whoever asks while one waits or runs gets that one. When *Check Now* was pressed and it does not look at all lines, one that does follows it, once, however
 * often the button was pressed. ⛔ Not inside a transaction: two who ask at the same moment would lose the second one's.
 */
export const askForCheck = async (ctx: Ctx, { organization, why, by }: { organization: Organization; why: 'night' | 'closing' | 'button'; by: string | null }): Promise<Check> => {
  const Checks = ctx.api.object('erp_check');
  for (;;) {
    const there = await checkNow(ctx, organization);
    if (there) {
      if (why !== 'button' || there.all_lines || there.followed) return there;
      if ((await Checks.update({ followed: true, followed_for: by }, { multi: true, where: { id: there.id, slot: 'now' } })) === 1) return there;
      continue; // it has just ended
    }
    const all_lines = why === 'button' || !(await lastDone(ctx, organization, { all_lines: true, ended_at: { $gt: new Date(Date.now() - 6 * DAY).toISOString() } }));
    try {
      return (await Checks.insert({ ...own(organization), slot: 'now', status: 'waiting', why, asked_by: by, asked_at: new Date().toISOString(), all_lines })) as Check;
    } catch (error: any) {
      if (error?.code !== 'DUPLICATE_RECORD') throw error; // somebody else has asked at the same moment
    }
  }
};
