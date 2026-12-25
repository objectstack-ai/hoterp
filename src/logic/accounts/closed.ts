import type { Ctx } from '../context.js';
import { dayText } from '../days.js';
import { organizationOf, type Organization } from '../exchange-rates.js';

/**
 * Through which day the accounts are closed: rule 86 of docs/stages/03/design.md. ⛔ The one place that knows it. Whatever posts or reverses a bill, a payment or a cost entry, matches, writes off or values goods
 * asks here, so that nothing is dated in a closed period by one of them.
 */

/** The newest closing is in force, whatever its day, as for stock. Null while the accounts were never closed. */
export const accountsClosedThrough = async (ctx: Ctx, organization: Organization = organizationOf(ctx as Parameters<typeof organizationOf>[0])): Promise<string | null> => {
  const [closing] = await ctx.api.object('erp_accounts_closing').find({
    where: organization ? { organization_id: organization } : {}, orderBy: [{ field: 'created_at', order: 'desc' }, { field: 'id', order: 'desc' }], fields: ['closed_through'], limit: 1,
  });
  return closing ? dayText(closing.closed_through) : null;
};

/** Refuses the date of a document in a closed period. */
export const refuseClosedAccounts = async (ctx: Ctx, date: string, organization?: Organization) => {
  const closed_through = await accountsClosedThrough(ctx, organization);
  if (closed_through && date <= closed_through) throw { code: 'ACCOUNTS_CLOSED', params: { date, closed_through } };
};

/** The day after this one, both as YYYY-MM-DD. */
export const dayAfter = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
