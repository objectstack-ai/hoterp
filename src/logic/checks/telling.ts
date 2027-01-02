import type { Ctx } from '../context.js';
import type { Organization } from '../exchange-rates.js';
import { rowsById } from '../records.js';
import { lastDone, own, type Check } from './asking.js';
import type { Whose } from '../../objects/kept-numbers.js';

/**
 * Rule 405 of docs/stages/07/design.md: who is told of new differences, and of a check that failed or does not end. One notice for each person, whichever of these they are. A row of `erp_check_notice` is one:
 * its hook writes the words (src/hooks/check-notice.hook.ts) and a flow sends it.
 *
 * PLATFORM-GAP objectstack-ai/objectstack#47086: a job cannot ask who holds a capability. So these are the people with HotERP's own positions and permission sets. Whoever may rebuild by a set of the company's own finds the number on *Home*, and the
 * administrators are told in any case.
 */
const MAY_REBUILD: Record<Whose, string[]> = { stock: ['erp_stock_manager', 'erp_administrator'], money: ['erp_accounts_manager', 'erp_administrator'] };

/** By the id of a user what they may rebuild, and whether they administer the organization. */
const toTell = async (ctx: Ctx, organization: Organization) => {
  const at = new Date().toISOString();
  const isOn = ({ valid_from, valid_until }: { valid_from?: unknown; valid_until?: unknown }) => !(valid_from && new Date(valid_from as string).toISOString() > at) && !(valid_until && new Date(valid_until as string).toISOString() <= at);
  // A position or a set that is held without an organization counts in every one.
  const here = organization ? { $or: [{ organization_id: organization }, { organization_id: null }] } : {};
  const people = new Map<string, Set<Whose | 'administrator'>>();
  const add = (user: unknown, as: Whose | 'administrator') => { if (typeof user === 'string') people.set(user, (people.get(user) ?? new Set()).add(as)); };
  for (const whose of ['stock', 'money'] as const) {
    for (const row of await ctx.api.object('sys_user_position').find({ where: { position: { $in: MAY_REBUILD[whose] }, ...here }, limit: 1000 })) if (isOn(row)) add(row.user_id, whose);
    for (const row of await ctx.api.object('sys_user_permission_set').find({ where: { permission_set: MAY_REBUILD[whose][0], ...here }, limit: 1000 })) if (isOn(row)) add(row.user_id, whose);
  }
  const members = await ctx.api.object('sys_member').find({ where: own(organization), fields: ['user_id', 'role'], limit: 10_000 });
  for (const { user_id, role } of members) if (String(role).split(',').some((one) => ['owner', 'admin'].includes(one.trim()))) add(user_id, 'administrator');
  const isMember = new Set(members.map(({ user_id }) => user_id));
  const users = await rowsById(ctx, 'sys_user', [...people.keys()], ['banned']);
  return new Map([...people].filter(([id]) => isMember.has(id) && users.has(id) && !users.get(id)!.banned));
};

/** One notice for everybody whom the new differences are for: how many, and the first three. */
export const tellNews = async (ctx: Ctx, check: Check, organization: Organization) => {
  const Differences = ctx.api.object('erp_difference');
  const isNew = { ...own(organization), status: 'open' as const, told: false };
  const counts = { stock: await Differences.count({ where: { ...isNew, whose: 'stock' } }), money: await Differences.count({ where: { ...isNew, whose: 'money' } }) };
  if (!counts.stock && !counts.money) return;
  const first = (whose: Whose[]) => Differences.find({ where: { ...isNew, whose: { $in: whose } }, orderBy: [{ field: 'found_at', order: 'asc' }, { field: 'id', order: 'asc' }], fields: ['kind', 'whose', 'record_name', 'kept', 'worked_out'], limit: 3 });
  const firsts = { stock: await first(['stock']), money: await first(['money']), both: await first(['stock', 'money']) };
  const people = await toTell(ctx, organization);
  await ctx.api.transaction(async () => {
    // Two that end one after the other would tell the same ones.
    if (!(await Differences.update({ told: true }, { multi: true, where: isNew }))) return;
    for (const [recipient, as] of people) {
      const theirs = (['stock', 'money'] as Whose[]).filter((whose) => as.has('administrator') || as.has(whose));
      const count = theirs.reduce<number>((sum, whose) => sum + counts[whose], 0);
      if (!count) continue;
      // Whoever only administers reads no amounts of money in a notice, and nobody what an item is worth.
      const lines = firsts[theirs.length > 1 ? 'both' : theirs[0]].map(({ kind, whose, record_name, kept, worked_out }) => ({ kind, record_name, ...(kind !== 'cost_value' && (whose === 'stock' || as.has('money')) ? { kept, worked_out } : {}) }));
      await ctx.api.object('erp_check_notice').insert({ ...own(organization), recipient, what: 'differences', check: check.id, count, lines });
    }
  }, { require: true });
};

/** A check that failed or does not end is told once, until one has ended well. */
export const tellThatNoneEnds = async (ctx: Ctx, check: Check, organization: Organization, what: 'failed' | 'late') => {
  const Checks = ctx.api.object('erp_check');
  const well = await lastDone(ctx, organization);
  if (await Checks.findOne({ where: { ...own(organization), told: true, ...(well && { asked_at: { $gt: well.asked_at! } }) }, fields: ['id'] })) return;
  const people = await toTell(ctx, organization);
  await ctx.api.transaction(async () => {
    if ((await Checks.update({ told: true }, { multi: true, where: { id: check.id, told: false } })) !== 1) return;
    for (const recipient of people.keys()) await ctx.api.object('erp_check_notice').insert({ ...own(organization), recipient, what, check: check.id });
  }, { require: true });
};
