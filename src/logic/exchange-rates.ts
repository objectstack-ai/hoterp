import type { Ctx } from './context.js';
import { dayText } from './days.js';

/** Whose settings and rates count: every record has the organization it belongs to, and none in an installation with one. */
export type Organization = string | null | undefined;
const of = (organization: Organization) => (organization ? { organization_id: organization } : {});
export const organizationOf = (ctx: { user?: { organizationId?: string | null } | null; session?: { organizationId?: string | null } | null }): Organization => ctx.user?.organizationId ?? ctx.session?.organizationId;

/**
 * The company's own currency (rule 93), or null while none is chosen.
 *
 * The platform tells a body the currency of the organization that it runs for: the one that it remembers from the first bill or exchange rate, else that of the environment variable
 * OS_LOCALIZATION_CURRENCY, else the setting. A job runs for no organization. It is told that of the only one; where there are several, the setting of the organization in question decides.
 *
 * PLATFORM-GAP objectstack-ai/objectstack#45991: a job is not told what the platform remembers. So the variable stays set: once it is taken away, and none is chosen in the settings, the costs of the
 * night have no currency, while bills go on.
 */
export const companyCurrency = async (ctx: Ctx, organization: Organization): Promise<string | null> => {
  const own = organizationOf(ctx);
  const told = ctx.currency || null;
  const isTheOnly = async () => !own && !(await ctx.api.object('sys_organization').find({ where: { id: { $ne: organization } }, fields: ['id'], limit: 1 })).length;
  if (told && (!organization || organization === own || (await isTheOnly()))) return told;
  const setting = await ctx.api.object('sys_setting').findOne({ where: { namespace: 'localization', key: 'currency', scope: 'tenant', ...of(organization) } });
  return setting?.value || (own ? null : told);
};
/** For whatever posts a bill, a credit, a receipt or a payment, or makes one, before anything else: refuses while the company has no currency (rule 93), and answers it. */
export const needCompanyCurrency = async (ctx: Ctx): Promise<string> => {
  const currency = await companyCurrency(ctx, organizationOf(ctx));
  if (!currency) throw { code: 'COMPANY_CURRENCY_MISSING' };
  return currency;
};

/**
 * How much of `currency` one unit of the company's currency bought on that day: the newest of the platform's rates from that day or an earlier one. `or_later` answers the first one after it when there is none.
 * Null when there is none at all. It is as the driver answers it: read it with `scaled` of amounts.ts.
 */
export const rateOn = async (ctx: Ctx, currency: string, day: string, organization: Organization, or_later = false): Promise<unknown> => {
  const Rates = ctx.api.object('sys_exchange_rate');
  const first = (when: object, order: 'asc' | 'desc') =>
    Rates.find({ where: { currency, effective_date: when, ...of(organization) }, orderBy: [{ field: 'effective_date', order }], limit: 1 });
  const [found] = await first({ $lte: dayText(day) }, 'desc');
  if (found) return found.rate;
  const [later] = or_later ? await first({ $gt: dayText(day) }, 'asc') : [];
  return later ? later.rate : null;
};
