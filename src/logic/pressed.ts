import type { AppObjectName } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { callerMay } from './context.js';

/**
 * What the buttons have in common. An action has the system's rights. So `pressedBy` checks for the caller that they may see the record, which the platform read
 * as the caller for `ctx.record`, and that they hold the capability.
 */
type Pressed = Pick<ActionContext<AppObjectName>, 'user' | 'record' | 'recordLoadDenied'>;
/** For a button of everybody who may see the record, and for one that asks for the rights by itself. */
export const refuseUnseen = (ctx: Pressed) => {
  if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
};
export const pressedBy = (ctx: Pressed, capability: string) => {
  refuseUnseen(ctx);
  if (!callerMay(ctx, capability)) throw { code: 'NOT_ALLOWED' };
};
export const isEmpty = (value: unknown) => value == null || !String(value).trim();

/** What a list sends to an action that is for ticked rows. */
export interface Ticked {
  _selectedIds?: string[];
}
/**
 * The ids an action works on that is for ticked rows of a list and for one row by itself: src/actions/ticked.ts. The platform has read every one of them as the
 * caller; there are none when a record is not theirs to see.
 */
export const tickedOf = (input: Ticked, ctx: Pressed & { recordId?: string | null }): string[] =>
  input._selectedIds?.length ? input._selectedIds : ctx.recordId && ctx.record && !ctx.recordLoadDenied ? [ctx.recordId] : [];
/** The same two for an action on ticked rows, with what `tickedOf` answers. */
export const refuseNoneTicked = (ctx: Pick<Pressed, 'user'>, ticked: string[]) => {
  if (!ctx.user || !ticked.length) throw { code: 'DOCUMENT_NOT_FOUND' };
};
export const mayPressOn = (ctx: Pick<Pressed, 'user'>, ticked: string[], capability: string) => {
  refuseNoneTicked(ctx, ticked);
  if (!callerMay(ctx, capability)) throw { code: 'NOT_ALLOWED' };
};
