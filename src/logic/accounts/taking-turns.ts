import type { Ctx } from '../context.js';
import type { Organization } from '../exchange-rates.js';

/** The closings of the accounts and those of stock come one after another. Inside a transaction only. A company without settings has no turns: its row is there from the installation on. */
export const takeTurn = (ctx: Ctx, organization: Organization) =>
  ctx.api.object('erp_settings').update({ key: 'settings' }, { multi: true, where: { key: 'settings', ...(organization && { organization_id: organization }) } });
