import type { ActionContext } from '@objectstack/spec/ui';
import { organizationOf } from '../exchange-rates.js';
import { mayPress } from '../not-built-yet.js';
import { askForCheck, checkNow } from './asking.js';
import { failStopped } from './ending.js';

/** *Check Now*: for who puts differences right, and for whoever administers the organization, whom the platform gives `setup.write`. */
export const pressCheckNow = async (_input: unknown, ctx: ActionContext<undefined, unknown>) => {
  mayPress(ctx, ['erp_check_now', 'setup.write'], 'list');
  const organization = organizationOf(ctx as Parameters<typeof organizationOf>[0]);
  // One that stopped for the third time has failed, also when no job runs that would say so (rule 402).
  const there = await checkNow(ctx, organization);
  if (there) await failStopped(ctx, there, organization);
  const { check_number } = await askForCheck(ctx, { organization, why: 'button', by: ctx.user!.id! });
  return { check: check_number };
};
