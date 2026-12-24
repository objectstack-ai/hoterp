import { CURRENCY_FRACTION_DIGITS } from '@objectstack/spec/data';
import { defineAction } from '@objectstack/spec/ui';
import { refusals } from '../posting/refusals.js';

/** Most currencies have two, so only the others are in the text. */
const OTHER_DECIMALS = Object.fromEntries(Object.entries(CURRENCY_FRACTION_DIGITS).filter(([, digits]) => digits !== 2));

/**
 * The one body that may name the cost: everybody who holds its capability sees the field. It writes nothing else, so it waits for nobody.
 *
 * PLATFORM-GAP objectstack-ai/objectstack#44366: a body is not told the currency of its organization, so this reads the setting as `days.ts` reads the time zone. ⚠ It does
 * not see a currency that the environment variable OS_LOCALIZATION_CURRENCY sets. Without any, two decimals are taken.
 */
const ENTER_COST = `
if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!(ctx.user.systemPermissions ?? []).includes('erp_see_maintenance_costs')) throw { code: 'NOT_ALLOWED' };
const none = input.outside_cost == null || input.outside_cost === '';
const cost = none ? null : Number(input.outside_cost);
if (!none) {
  if (!(cost >= 0)) throw { code: 'COST_NOT_POSSIBLE' };
  if (cost >= 1e12) throw { code: 'COST_NOT_POSSIBLE', reason: 'too_high', params: { cost: String(input.outside_cost) } };
  const organization_id = ctx.user.organizationId ?? ctx.session?.organizationId;
  const setting = await ctx.api.object('sys_setting').findOne({
    where: { namespace: 'localization', key: 'currency', scope: 'tenant', ...(organization_id ? { organization_id } : {}) },
  });
  const currency = setting?.value;
  const decimals = ${JSON.stringify(OTHER_DECIMALS)}[currency] ?? 2;
  if (Number(cost.toFixed(decimals)) !== cost)
    throw { code: 'COST_NOT_POSSIBLE', reason: !currency ? 'two_decimals' : decimals ? 'decimals' : 'whole', params: { cost: String(input.outside_cost), currency, decimals: String(decimals) } };
}
await ctx.api.object('erp_maintenance_job').update({ id: ctx.recordId, outside_cost: cost });
`;

/** Rule 168. In any state, because the bill comes later. */
export const EnterMaintenanceCost = defineAction({
  name: 'erp_enter_maintenance_cost',
  label: 'Enter Cost',
  objectName: 'erp_maintenance_job',
  icon: 'receipt',
  type: 'script',
  order: 9,
  locations: ['record'],
  requiredPermissions: ['erp_see_maintenance_costs'],
  description: 'What the outside firm charged. It is for information only and posts nothing.',
  submitText: 'Save',
  params: [{ field: 'outside_cost', defaultFromRow: true, helpText: 'Without tax. Leave empty to remove it.' }],
  successMessage: 'The cost of {{ record.job_number }} is saved.',
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'COST_NOT_POSSIBLE'),
  body: { language: 'js', source: ENTER_COST, capabilities: ['api.read', 'api.write'], timeoutMs: 30_000 },
});
