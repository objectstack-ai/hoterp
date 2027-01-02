import type { HookContext } from '@objectstack/spec/data';
import { takeTurn } from '../accounts/taking-turns.js';
import { organizationOf } from '../exchange-rates.js';
import { compare, rowsById } from '../records.js';
import { approversAmong } from './people.js';
import { namesOf, peopleOf } from './waiting.js';

/** The kinds without a price that whoever writes them may see. */
const WITHOUT_AMOUNT = ['purchase_request', 'issue', 'transfer'];

/** Rule 341 of docs/stages/07/design.md for a row of *Approvals*, on insert and update. One that is not active needs no approver any more: whoever left can stay in it. */
export const approvalRuleSaved = async (ctx: HookContext<'erp_approval_rule', 'beforeInsert' | 'beforeUpdate'>) => {
  const row = { ...ctx.previous, ...ctx.input };
  const active = row.active !== false;
  const above = Number(row.above ?? 0);
  if (WITHOUT_AMOUNT.includes(row.kind!) && above !== 0) throw { code: 'NO_AMOUNT_FOR_KIND' };
  ctx.input.active_key = active ? `${row.kind} ${above}` : null;
  if (!active) return;
  const people = [...new Set(peopleOf(row.approvers))].sort(compare);
  if (!people.length) throw { code: 'APPROVERS_MISSING' };
  const approvers = await approversAmong(ctx, people);
  if (approvers.length !== people.length) {
    const users = await rowsById(ctx, 'sys_user', people, ['banned']);
    const inactive = people.filter((id) => users.get(id)?.banned);
    const missing = inactive.length ? inactive : people.filter((id) => !approvers.includes(id));
    throw { code: 'NOT_AN_APPROVER', reason: inactive.length ? 'inactive' : 'position', params: { people: await namesOf(ctx, missing) } };
  }
  // Of two people who save the same row at once the second waits here, and then finds the row of the first. Without this only the unique key would refuse it, in the words of the platform.
  await takeTurn(ctx, organizationOf(ctx));
  const [other] = await ctx.api.object('erp_approval_rule').find({ where: { active_key: ctx.input.active_key, ...(ctx.previous ? { id: { $ne: ctx.previous.id } } : {}) }, fields: ['id'], limit: 1 });
  if (other) throw { code: 'APPROVAL_ROW_TAKEN' };
};
