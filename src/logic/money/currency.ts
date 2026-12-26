import type { Ctx } from '../context.js';
import { divided, fromCoins, inCoins, scaled } from '../amounts.js';
import { decimalsOf } from '../currencies.js';
import { companyCurrency as chosenCurrency, organizationOf, rateOn } from '../exchange-rates.js';

/** An action has the system's rights, so it keeps to the organization of its caller by itself. */
export const ownOrganization = (ctx: Ctx) => {
  const organization_id = organizationOf(ctx);
  return organization_id ? { organization_id } : {};
};

/** The currency of the caller's company. Refuses while none is chosen. */
export const companyCurrency = async (ctx: Ctx): Promise<string> => {
  const currency = await chosenCurrency(ctx, organizationOf(ctx));
  if (!currency) throw { code: 'COMPANY_CURRENCY_MISSING' };
  return currency;
};

/** The exchange rates that are in force on a day: how much of each currency one unit of the company's buys. A currency that has none is left out. */
export const ratesOn = async (ctx: Ctx, company: string, currencies: string[], date: string): Promise<Map<string, unknown>> => {
  const rates = new Map<string, unknown>([[company, 1]]);
  for (const currency of new Set(currencies)) {
    const rate = rates.has(currency) ? null : await rateOn(ctx, currency, date, organizationOf(ctx));
    if (rate != null) rates.set(currency, rate);
  }
  return rates;
};

/** An amount in the currency of the company, rounded once. `rate` is how much of the other currency one unit of it buys, with twelve decimals at most. */
export const inCompanyCurrency = (amount: number, currency: string, rate: unknown, company: string) =>
  fromCoins(divided(inCoins(amount, currency) * 10n ** BigInt(12 + decimalsOf(company)), scaled(rate, 12) * 10n ** BigInt(decimalsOf(currency))), company);
