import type { ActionContext } from '@objectstack/spec/ui';
import { callerMay } from '../context.js';
import { allOf, byId, compare } from '../records.js';
import { accountsOf } from './account-names.js';
import { ofCompany, type Export } from './collecting.js';

/** The button *Accounts of Outside Work* of Settings: rule 293 of docs/stages/05/design.md. */
export const servicesElsewhere = async (_input: undefined, ctx: ActionContext<'erp_settings', undefined>) => {
  if (!ctx.user || !callerMay(ctx, 'erp_enter_money')) throw { code: 'NOT_ALLOWED' };
  const company = { organization_id: ctx.user.organizationId ?? ctx.session?.organizationId };
  const [bills, orders] = [await allOf(ctx, 'erp_bill_of_materials_operation', { service: { $ne: null } }, ['service']), await allOf(ctx, 'erp_work_order_operation', { service: { $ne: null } }, ['service'])];
  const { items, accountOf } = await (await accountsOf(ctx, company as Export))('purchase', [...new Set([...bills, ...orders].map(({ service }) => service))].map((item) => ({ item })));
  const settings = await ctx.api.object('erp_settings').findOne({ where: ofCompany(company as Export), fields: ['production_account'] });
  const production = settings?.production_account ?? null;
  const elsewhere = [...items.values()].map((item) => ({ item, account: accountOf({ item: item.id }) })).filter(({ account }) => production === null || account !== production);
  const [services, groups] = [await byId(ctx, 'erp_item', elsewhere.map(({ item }) => item.id), ['code', 'name']), await byId(ctx, 'erp_item_group', elsewhere.map(({ item }) => item.item_group), ['name'])];
  return {
    production: production ?? '',
    services: elsewhere
      .map(({ item, account }) => ({ service: services.get(item.id)!.code, name: services.get(item.id)!.name, group: groups.get(item.item_group!)?.name ?? '', account: account ?? '' }))
      .sort((a, b) => compare(a.service, b.service)),
  };
};
