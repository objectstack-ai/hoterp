import { organizationOf } from '../exchange-rates.js';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { inChunks, rowsById } from '../records.js';

/** Who may decide: rules 341 and 345 of docs/stages/07/design.md. A position, a permission set and a person can end or be switched off at any time, so this is read at every press. */
const APPROVER = 'erp_approver';
/** What the platform gives whoever administers an organization. It asks these people when it finds nobody else, and they can decide any request. */
const ADMINISTERS = ['organization_admin', 'organization_admin_no_bypass'];

const isInForce = ({ valid_from, valid_until }: Row) => {
  const now = Date.now();
  return (!valid_from || new Date(valid_from).getTime() <= now) && (!valid_until || now < new Date(valid_until).getTime());
};
/** Those of these people who hold it, by assignments of the caller's organization, or of none. */
const holding = async (ctx: Ctx, object: string, where: object, people: string[]) => {
  const organization = organizationOf(ctx);
  const held = new Set<string>();
  for (const user_id of inChunks(people, 100))
    for (const row of (await rowsOf(ctx, object).find({ where: { ...where, user_id: { $in: user_id } }, limit: 1000 })) as Row[])
      if (isInForce(row) && (!row.organization_id || !organization || row.organization_id === organization)) held.add(row.user_id);
  return held;
};
const active = async (ctx: Ctx, people: readonly string[]) => [...(await rowsById(ctx, 'sys_user', people, ['banned'])).values()].filter(({ banned }) => !banned).map(({ id }) => id);

/** Those of these people, in the same order, who are active and hold the position *Approver*. */
export const approversAmong = async (ctx: Ctx, people: readonly string[]): Promise<string[]> => {
  const present = await active(ctx, people);
  if (!present.length) return [];
  const held = await holding(ctx, 'sys_user_position', { position: APPROVER }, present);
  return present.filter((id) => held.has(id));
};
/** Whether the answer of this person counts, as far as it hangs on what they are: an active *Approver*, or an active administrator of the organization. */
export const mayDecide = async (ctx: Ctx, person: string): Promise<boolean> =>
  (await approversAmong(ctx, [person])).length > 0 || ((await active(ctx, [person])).length > 0 && (await holding(ctx, 'sys_user_permission_set', { permission_set: { $in: ADMINISTERS } }, [person])).size > 0);
