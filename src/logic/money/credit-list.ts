import type { ActionContext } from '@objectstack/spec/ui';
import { inCoins } from '../amounts.js';
import { callerMay } from '../context.js';
import { dayOf } from '../days.js';
import { allOf, compare, inChunks } from '../records.js';
import { inWords } from './amounts.js';
import { companyCurrency, ownOrganization } from './currency.js';
import { exposureOf, inCompany, type Exposure } from './exposure.js';

/** Never below zero: whoever has paid too much uses nothing. Rounded down, so that 100 % is said only of a limit that is reached. Of whole coins: 0.29 times 100 is a little less than 29. */
const percent = (sum: number, limit: number, currency: string) => (limit > 0 && sum > 0 ? Math.floor((Number(inCoins(sum, currency)) * 100) / Number(inCoins(limit, currency))) : 0);

/**
 * *Credit Limits* on the list of customers: everybody who has a limit or is on hold, with what counts against the limit now (rule 85 of docs/stages/03/design.md). Those who are nearest to it stand first, and
 * those without a limit last. Where a currency has no exchange rate, Confirm would be refused, and the list says which one it is.
 */
export const creditLimits = async (_input: unknown, ctx: ActionContext<'erp_customer', unknown>) => {
  if (!ctx.user) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (!callerMay(ctx, 'erp_see_credit')) throw { code: 'NOT_ALLOWED' };
  const customers = await allOf(ctx, 'erp_customer', { ...ownOrganization(ctx), $or: [{ credit_limit: { $ne: null } }, { on_hold: true }] }, ['code', 'name', 'credit_limit', 'on_hold']);
  const currency = await companyCurrency(ctx);
  const counted = new Map<string, Exposure>();
  for (const some of inChunks(customers.map(({ id }) => id), 100)) for (const [id, sums] of await exposureOf(ctx, some)) counted.set(id, sums);
  const owed = await inCompany(ctx, customers.map(({ id }) => counted.get(id)!), currency, dayOf(ctx, new Date()));
  const onHold = await ctx.text('on_hold');
  const rows = customers.map(({ code, name, credit_limit, on_hold }, i) => {
    const limit = credit_limit == null ? null : Number(credit_limit);
    const { owed: sum, missing } = owed[i];
    // Whoever may have nothing and owes something is as far above it as can be.
    const used = limit == null ? null : missing ? Infinity : limit > 0 ? sum / limit : sum > 0 ? Infinity : 0;
    return {
      used,
      row: {
        code, customer: name, on_hold: on_hold ? onHold : null, missing: missing ?? null, owed: missing ? null : inWords(sum, currency), limit: limit == null ? null : inWords(limit, currency),
        left: limit == null || missing ? null : inWords(limit - sum, currency), used: used == null || used === Infinity ? null : `${percent(sum, limit!, currency)} %`,
      },
    };
  });
  return { currency, customers: rows.sort((a, b) => compare(b.used ?? -Infinity, a.used ?? -Infinity) || compare(a.row.code, b.row.code)).map(({ row }) => row) };
};
