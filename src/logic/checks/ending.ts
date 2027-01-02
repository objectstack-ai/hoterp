import type { Ctx } from '../context.js';
import type { Organization } from '../exchange-rates.js';
import { askForCheck, type Check } from './asking.js';
import { tellThatNoneEnds } from './telling.js';

/** How a check ends, and when one that was begun has stopped: rule 402 of docs/stages/07/design.md. The job asks here, and so does *Check Now*. */
const LONGEST_SILENCE = 10 * 60_000;
const MOST_TRIES = 3;
export const now = () => new Date().toISOString();
export const Checks = (ctx: Ctx) => ctx.api.object('erp_check');
export const inForce = (check: Check) => ({ id: check.id, slot: 'now', attempt: check.attempt });

/** Ends the check, whatever came of it, and asks for the one that is to follow. False when somebody else has it by now. */
export const end = async (ctx: Ctx, check: Check, organization: Organization, outcome: object) => {
  const ended = await Checks(ctx).update({ ...outcome, slot: null, ended_at: now(), attempt: check.attempt! + 1 }, { multi: true, where: inForce(check) });
  if (ended !== 1) return false;
  const { followed, followed_for } = (await Checks(ctx).findOne({ where: { id: check.id }, fields: ['id', 'followed', 'followed_for'] }))!;
  if (followed) await askForCheck(ctx, { organization, why: 'button', by: followed_for ?? null });
  return true;
};
/** After the third beginning the check has failed. Before that the next run of the job begins it again. */
export const giveUp = async (ctx: Ctx, check: Check, organization: Organization, why: { failed_because: 'stopped' | 'error'; error?: string }) => {
  if (check.tries! < MOST_TRIES) return void (await Checks(ctx).update({ sign_of_life: null, attempt: check.attempt! + 1 }, { multi: true, where: inForce(check) }));
  if (await end(ctx, check, organization, { status: 'failed', ...why })) await tellThatNoneEnds(ctx, check, organization, 'failed');
};
/** Whether one that is running has shown no sign of life for ten minutes, or an attempt of it has ended with an error: then it counts as stopped. */
export const isSilent = ({ sign_of_life }: Check) => !sign_of_life || Date.now() - new Date(sign_of_life).getTime() > LONGEST_SILENCE;
/** One that was begun three times and stopped each time has failed, and whoever finds it so first writes that. Answers whether it is one. */
export const failStopped = async (ctx: Ctx, check: Check, organization: Organization) => {
  if (check.status !== 'running' || check.tries! < MOST_TRIES || !isSilent(check)) return false;
  await giveUp(ctx, check, organization, { failed_because: 'stopped' });
  return true;
};
