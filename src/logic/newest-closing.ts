import type { Ctx } from './context.js';
import type { Organization } from './exchange-rates.js';

/**
 * The closing in force is the one that was entered last, whatever its day, for stock (rule 13) and for the accounts (rule 86). ⛔ Not by `created_at`: two servers write it, each by its own clock. Whoever adds a
 * closing has the settings of the company until it is saved (`takeTurn` in accounts/taking-turns.ts) and gives it the next `turn`. Several of stock in one
 * request share one, and `created_at` decides between them: one server wrote them, one after another. Those from before there were turns have none, and are older than all that have one.
 */
export const newestClosing = async (ctx: Ctx, object: 'erp_stock_closing' | 'erp_accounts_closing', organization: Organization) => {
  const own = organization ? { organization_id: organization } : {};
  const last = async (where: object) => {
    const [closing] = await ctx.api.object(object as 'erp_stock_closing').find({
      where: { ...own, ...where }, orderBy: [{ field: 'turn', order: 'desc' }, { field: 'created_at', order: 'desc' }, { field: 'id', order: 'desc' }], fields: ['closed_through', 'turn'], limit: 1,
    });
    return closing;
  };
  return (await last({ turn: { $gt: 0 } })) ?? (await last({ turn: null }));
};

/** The turn of the closing that is added next. */
export const nextTurn = async (ctx: Ctx, object: 'erp_stock_closing' | 'erp_accounts_closing', organization: Organization) => Number((await newestClosing(ctx, object, organization))?.turn ?? 0) + 1;
