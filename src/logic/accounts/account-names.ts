import type { Side } from '../../objects/money.js';
import type { Ctx, Row } from '../context.js';
import { allOf, byId } from '../records.js';
import { ofCompany, type Export } from './collecting.js';

/**
 * The accounts that the lines of bills are booked to, by the names they have in the accounting software: rule 91 of docs/stages/03/design.md. Empty where the company has written none.
 *
 * - A line without goods goes to the account of its category.
 * - What is sold, and a service that is bought, goes to the account of its item group or, where that has none, of the nearest group above.
 * - Goods for stock are bought to *cost of goods*, which is one account in Settings.
 */
export const accountsOf = async (ctx: Ctx, made: Export) => {
  const groups = new Map((await allOf(ctx, 'erp_item_group', ofCompany(made), ['parent_group', 'sales_account', 'purchase_account'])).map((group) => [group.id, group]));
  const settings = await ctx.api.object('erp_settings').findOne({ where: ofCompany(made) });
  const nearest = (id: string | null | undefined, field: 'sales_account' | 'purchase_account') => {
    // A group cannot be above itself, but a loop would run for ever.
    for (let group = groups.get(id!), steps = 0; group && steps < 100; group = groups.get(group.parent_group!), steps++) if (group[field]) return group[field];
    return null;
  };
  /** For these lines of bills. */
  return async (side: Side, lines: Row[]) => {
    const items = await byId(ctx, 'erp_item', lines.map((line) => line.item), ['code', 'kind', 'item_group']);
    const categories = await byId(ctx, 'erp_bill_category', lines.map((line) => line.category), ['name', 'account']);
    const accountOf = (line: Row): string | null => {
      const item = items.get(line.item);
      if (!item) return categories.get(line.category)?.account ?? null;
      if (side === 'sales') return nearest(item.item_group, 'sales_account') ?? null;
      return (item.kind === 'service' ? nearest(item.item_group, 'purchase_account') : settings?.cost_of_goods_account) ?? null;
    };
    return { items, categories, accountOf };
  };
};
export type AccountsOf = Awaited<ReturnType<typeof accountsOf>>;
