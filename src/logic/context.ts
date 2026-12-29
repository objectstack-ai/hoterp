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
export const asEntered = <C extends LineHook>(ctx: C): any => ({ ...ctx, event: 'beforeInsert', previous: undefined, input: { ...ctx.input } });
