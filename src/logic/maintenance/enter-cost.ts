import type { ActionContext } from '@objectstack/spec/ui';
import { decimalsOf } from '../currencies.js';
import { pressedBy } from './job-buttons.js';

type Input = { outside_cost?: number | string | null };
/**
 * Rule 168. The one function that may name the cost: everybody who holds its capability sees the field. It writes nothing else, so it waits for nobody.
 *
 * PLATFORM-GAP objectstack-ai/objectstack#45099: an action is not told the currency of its organization, so this reads the setting. ⚠ It does
 * not see a currency that the environment variable OS_LOCALIZATION_CURRENCY sets.
 */
export const enterCost = async (input: Input, ctx: ActionContext<'erp_maintenance_job', Input>) => {
  pressedBy(ctx, 'erp_see_maintenance_costs');
  const none = input.outside_cost == null || input.outside_cost === '';
  const cost = none ? null : Number(input.outside_cost);
  if (cost !== null) {
    if (!(cost >= 0)) throw { code: 'COST_NOT_POSSIBLE' };
    if (cost >= 1e12) throw { code: 'COST_NOT_POSSIBLE', reason: 'too_high', params: { cost: String(input.outside_cost) } };
    const organization_id = ctx.user.organizationId ?? ctx.session?.organizationId;
    const setting = await ctx.api.object('sys_setting').findOne({
      where: { namespace: 'localization', key: 'currency', scope: 'tenant', ...(organization_id ? { organization_id } : {}) },
    });
    const currency = setting?.value;
    const decimals = decimalsOf(currency);
    if (Number(cost.toFixed(decimals)) !== cost)
      throw { code: 'COST_NOT_POSSIBLE', reason: !currency ? 'two_decimals' : decimals ? 'decimals' : 'whole', params: { cost: String(input.outside_cost), currency, decimals: String(decimals) } };
  }
  await ctx.api.object('erp_maintenance_job').update({ id: ctx.recordId, outside_cost: cost });
};
