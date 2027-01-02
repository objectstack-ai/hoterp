import type { Ctx } from '../context.js';
import type { Organization } from '../exchange-rates.js';

/** The closings of the accounts and those of stock come one after another. Inside a transaction only. ⛔ Not by a row that somebody can have open: they would read that it was changed (#1019). */
export const takeTurn = async (ctx: Ctx, organization: Organization) => {
  const of = organization && { organization_id: organization };
  if (await ctx.api.object('erp_turn').update({ key: 'closing' }, { multi: true, where: { key: 'closing', ...of } })) return;
  // The row is there from the installation on, src/data/turn.ts. A company that has come by another way takes its settings, and one without those has no turns.
  await ctx.api.object('erp_settings').update({ key: 'settings' }, { multi: true, where: { key: 'settings', ...of } });
};
