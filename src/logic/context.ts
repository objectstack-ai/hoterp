import type { AppObjectName, BodyApi, BodyObjectApi } from '@objectstack/spec/data';

/** What the functions that hooks, actions and jobs share need of the `ctx` they were called with. A job has no `user`. */
export interface Ctx {
  api: BodyApi;
  timezone: string;
  /** The currency of the organization that it runs for, when one is chosen. `companyCurrency` of exchange-rates.ts asks it. */
  currency?: string;
  user?: { id?: string; systemPermissions?: string[]; organizationId?: string | null } | null;
  session?: { isSystem?: boolean; organizationId?: string | null } | null;
}

/** The events of a hook that looks at every change before it is written. */
export type Saves = 'beforeInsert' | 'beforeUpdate' | 'beforeDelete';

/** The `ctx` of a hook whose code serves several objects: `input` and `previous` are lines of any of them. */
export interface LineHook extends Ctx {
  event: string;
  input: any;
  previous: any;
  /** Set when the platform empties a link because the record it names is deleted. */
  referentialFieldClear?: unknown;
  /** Set when the platform deletes a line because its document is deleted. A person who deletes the line itself cannot set it. */
  referentialCascadeDelete?: unknown;
  /** Set by `asSavedAgain`: the line has come back from the recycle bin, and every line of its document can be read. `asEntered` sets it for one that comes back by itself, whose document must be there. */
  restored?: boolean;
}

/** An object whose name is known only when the function runs. Its fields are not checked: write `ctx.api.object('erp_…')` wherever the name is known. */
export const rowsOf = (ctx: Ctx, object: string) => ctx.api.object(object as AppObjectName) as unknown as BodyObjectApi;
/** A record of such an object. */
export type Row = Record<string, any> & { id: string };

/** Whether a person makes the change that a hook sees, and not an action or a job. */
export const isByPerson = (ctx: { user?: unknown; session?: { isSystem?: boolean } | null }) => Boolean(ctx.user && !ctx.session?.isSystem);

/**
 * For an action, whose body has the system's rights: whether its caller holds a capability, such as `erp_post_correction`. The platform gives an action their
 * list, `ctx.user.systemPermissions`. A hook does not get one.
 */
export const callerMay = (ctx: Pick<Ctx, 'user'>, capability: string) => (ctx.user?.systemPermissions ?? []).includes(capability);
/** Beside its own check, in every button that shows or writes what goods cost: the fields ask for the same. */
export const mustSeeCosts = (ctx: Pick<Ctx, 'user'>) => {
  if (!callerMay(ctx, 'erp_see_costs')) throw { code: 'NOT_ALLOWED' };
};

/**
 * Rule 25a of docs/stages/01/design.md, for a hook before a record comes back from the recycle bin: the `ctx` that the hook of a new record would get, so that it refuses what it would refuse to whoever enters the record now.
 * What it writes on `input` goes to a copy and is lost, because a restore may change nothing on the record. What the app keeps because of the record is written after the restore.
 */
export const asEntered = <C extends LineHook>(ctx: C): any => ({ ...ctx, event: 'beforeInsert', previous: undefined, input: { ...ctx.input }, restored: isBackAlone(ctx as { dispatch?: { mode: string } }) });

/**
 * The same after it is back, for the line of a document: runs `hooks`, those of a changed line, on a line that a person saves as it is, and writes what they make of it. So its document gets the totals and the tax with it.
 */
export const asSavedAgain = async (ctx: Omit<LineHook, 'input' | 'previous'> & { object: string; result: any }, ...hooks: ((ctx: any) => unknown)[]) => {
  const { id } = ctx.result;
  const saved = { ...ctx, event: 'beforeUpdate', restored: true, previous: ctx.result, input: {} as Record<string, unknown> };
  for (const hook of hooks) await hook(saved);
  const same = (one: unknown, other: unknown) => (one ?? null) === (other ?? null) || (typeof one === 'number' && other != null && one === Number(other));
  const changes = Object.entries(saved.input).filter(([field, value]) => !same(value, ctx.result[field]));
  if (changes.length) await rowsOf(ctx, ctx.object).update({ ...Object.fromEntries(changes), id });
};

/** Whether a line comes back by itself, or is the first of those that come back with their document. The totals are worked out once for all of them, or 500 lines would each read the 500. */
export const isFirstBack = ({ dispatch }: { dispatch?: { mode: string; index: number } }) => dispatch?.mode !== 'per-row' || dispatch.index === 0;
/** Whether the item of a line that is back has another base unit by now. Such a line is saved again also when it is not the first. */
export const hasOtherBaseUnit = async (ctx: Ctx & { result: any }) => {
  const { item, base_unit } = ctx.result;
  const is = item && (await ctx.api.object('erp_item').findOne({ where: { id: item }, fields: ['id', 'base_unit'] }));
  return Boolean(is && is.base_unit !== base_unit);
};
/** Whether it comes back by itself, and its document was there all the time. */
export const isBackAlone = ({ dispatch }: { dispatch?: { mode: string } }) => dispatch?.mode !== 'per-row';
