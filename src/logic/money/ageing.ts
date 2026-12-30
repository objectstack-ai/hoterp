import type { ActionContext } from '@objectstack/spec/ui';
import { fromCoins } from '../amounts.js';
import { dayOf, dayText } from '../days.js';
import { isEmpty } from '../pressed.js';
import { compare, rowsById } from '../records.js';
import { inWords } from './amounts.js';
import { ownOrganization } from './currency.js';
import { columnOf, COLUMNS, OPEN_ITEMS, openOn, refuseReader, steady, type MoneySide } from './open-items.js';

/**
 * *Ageing* on the lists of what is owed, on any day: a later one shows what will be overdue by then. One row for each customer or supplier and currency, those of a currency together and after them their sum, because currencies are never
 * added up.
 */
const ageing = (side: MoneySide) => async (input: { day?: string }, ctx: ActionContext<'erp_receivable' | 'erp_payable', unknown>) => {
  refuseReader(ctx, side);
  const day = isEmpty(input.day) ? dayOf(ctx, new Date()) : dayText(input.day);
  const { party } = OPEN_ITEMS[side];
  const own = ownOrganization(ctx);
  const sums = await steady(ctx, side, own, async () => {
    const found = new Map<string, { party: string; currency: string; coins: Record<string, bigint> }>();
    await openOn(ctx, side, day, own, (some) => {
      for (const { item, coins } of some) {
        const key = item.currency + '|' + item[party];
        if (!found.has(key)) found.set(key, { party: item[party], currency: item.currency, coins: Object.fromEntries([...COLUMNS, 'total'].map((column) => [column, 0n])) });
        const row = found.get(key)!.coins;
        row[columnOf(item, coins, day)] += coins;
        row.total += coins;
      }
    });
    return [...found.values()];
  });
  const parties = await rowsById(ctx, `erp_${party}`, sums.map((row) => row.party), ['code', 'name']);
  const shown = (coins: Record<string, bigint>, currency: string) => Object.fromEntries(Object.entries(coins).map(([column, sum]) => [column, inWords(fromCoins(sum, currency), currency)]));
  const rows: Record<string, string>[] = [];
  const until = day > dayOf(ctx, new Date()) ? await ctx.text('later', { day }) : day;
  for (const currency of [...new Set(sums.map((row) => row.currency))].sort(compare)) {
    const of = sums.filter((row) => row.currency === currency).map((row) => ({ ...row, code: parties.get(row.party)!.code as string, name: parties.get(row.party)!.name as string })).sort((a, b) => compare(a.code, b.code));
    for (const { code, name, coins } of of) rows.push({ code, party: name, currency, ...shown(coins, currency) });
    const all = Object.fromEntries([...COLUMNS, 'total'].map((column) => [column, of.reduce((sum, { coins }) => sum + coins[column], 0n)]));
    // A sign and no word: a word would be in the language of the company, and not in that of the reader.
    rows.push({ code: '', party: 'Σ', currency, ...shown(all, currency) });
  }
  return { day: until, rows };
};
export const ageingOfReceivables = ageing('sales');
export const ageingOfPayables = ageing('purchase');
