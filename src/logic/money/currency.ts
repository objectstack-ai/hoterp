import type { Ctx } from '../context.js';

/** An action has the system's rights, so it keeps to the organization of its caller by itself. */
export const ownOrganization = (ctx: Ctx) => {
  const organization_id = ctx.user?.organizationId ?? ctx.session?.organizationId;
  return organization_id ? { organization_id } : {};
};

/** The currency of the company, from its settings. */
export const companyCurrency = async (ctx: Ctx): Promise<string> => {
  const setting = await ctx.api.object('sys_setting').findOne({ where: { namespace: 'localization', key: 'currency', scope: 'tenant', ...ownOrganization(ctx) } });
  if (!setting?.value) throw { code: 'COMPANY_CURRENCY_MISSING' };
  return String(setting.value);
};

/** The exchange rates that are in force on a day: how much of each currency one unit of the company's buys. A currency that has none is left out. */
export const ratesOn = async (ctx: Ctx, company: string, currencies: string[], date: string): Promise<Map<string, number>> => {
  const rates = new Map([[company, 1]]);
  for (const currency of new Set(currencies)) {
    if (rates.has(currency)) continue;
    const [rate] = await ctx.api.object('sys_exchange_rate').find({ where: { ...ownOrganization(ctx), currency, effective_date: { $lte: date } }, orderBy: [{ field: 'effective_date', order: 'desc' }], limit: 1 });
    if (rate) rates.set(currency, Number(rate.rate));
  }
  return rates;
};
