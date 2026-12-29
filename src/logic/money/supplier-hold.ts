import type { HookContext } from '@objectstack/spec/data';
import type { Ctx, Row } from '../context.js';
import { byId } from '../records.js';

/** **Hold Payments** of a supplier: rule 95a of docs/stages/03/design.md. What a payment asks then is in approval-of-payments.ts. */
export interface Held {
  name: string;
  why: string;
  /** When the hold was last set, in milliseconds. An approval keeps it, and lets the payment through that hold only. */
  since: number;
}
const inMilliseconds = (moment: unknown) => new Date(moment as string).getTime();
/** Whether an approval that keeps this moment was given under this hold. */
export const isUnder = ({ since }: Held, moment: unknown) => moment != null && inMilliseconds(moment) === since;

/** Those of these suppliers to whom payments are on hold, by id. */
export const paymentsHeld = async (ctx: Ctx, suppliers: (string | null | undefined)[]) => {
  const held = [...(await byId(ctx, 'erp_supplier', suppliers, ['name', 'payments_on_hold', 'payments_held_because', 'payments_held_at']))].filter(([, { payments_on_hold }]) => payments_on_hold);
  return new Map<string, Held>(held.map(([id, { name, payments_held_because, payments_held_at }]) => [id, { name: name!, why: payments_held_because ?? '', since: inMilliseconds(payments_held_at) }]));
};

/** For the hook of a supplier: a hold that is set keeps the moment, and the reason goes when it is taken off. Another reason while it is on does not make it a new hold. */
export const holdChanged = async (ctx: Pick<HookContext, 'input' | 'previous'>) => {
  const { payments_on_hold } = { ...ctx.previous, ...ctx.input } as Partial<Row>;
  Object.assign(ctx.input, payments_on_hold ? { payments_held_at: new Date().toISOString() } : { payments_held_because: null });
};
