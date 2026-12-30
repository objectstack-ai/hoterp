import type { ActionContext } from '@objectstack/spec/ui';
import { organizationOf } from '../exchange-rates.js';
import { mayPress } from '../not-built-yet.js';
import { askForCheck } from './asking.js';

/** *Check Now*: for who puts differences right, and for whoever administers the organization, whom the platform gives `setup.write`. */
export const pressCheckNow = async (_input: unknown, ctx: ActionContext<undefined, unknown>) => {
  mayPress(ctx, ['erp_check_now', 'setup.write'], 'list');
  const { check_number } = await askForCheck(ctx, { organization: organizationOf(ctx as Parameters<typeof organizationOf>[0]), why: 'button', by: ctx.user!.id! });
  return { check: check_number };
};
