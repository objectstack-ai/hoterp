import type { AppObjectName, BodyApi, BodyObjectApi } from '@objectstack/spec/data';

/** What the functions that hooks, actions and jobs share need of the `ctx` they were called with. A job has no `user`. */
export interface Ctx {
  api: BodyApi;
  timezone: string;
  user?: { id?: string } | null;
}

/** The `ctx` of a hook whose code serves several objects: `input` and `previous` are lines of any of them. */
export interface LineHook extends Ctx {
  event: string;
  input: any;
  previous: any;
  session?: { isSystem?: boolean } | null;
}

/** An object whose name is known only when the function runs. Its fields are not checked: write `ctx.api.object('erp_…')` wherever the name is known. */
export const rowsOf = (ctx: Ctx, object: AppObjectName) => ctx.api.object(object) as unknown as BodyObjectApi;

/** Whether a person makes the change that a hook sees, and not an action or a job. */
export const isByPerson = (ctx: { user?: unknown; session?: { isSystem?: boolean } | null }) => Boolean(ctx.user && !ctx.session?.isSystem);
