import type { HookContext } from '@objectstack/spec/data';
import { CAN_WAIT } from '../approvals/waiting.js';
import { asSavedAgain, type Saves } from '../context.js';
import { draftOnly, lineOfDraft, PURCHASE_REQUEST } from '../drafts.js';
import { isUnitCode, refuseUnitEntered } from '../units-entered.js';

/** Rule 8 for a request: a change saved while its writer submits it is either part of that or refused, and so is its deletion. */
export const requestSaved = async (ctx: HookContext<'erp_purchase_request', 'beforeUpdate' | 'beforeDelete'>) => {
  await draftOnly(ctx, PURCHASE_REQUEST, CAN_WAIT);
};

/**
 * What the notice to the writer of a rejected request is called. A flow has no words in the language of the company, and whoever rejects may have chosen
 * another one, so *Reject* leaves them to this.
 */
export const requestRejected = async (ctx: HookContext<'erp_purchase_request', 'beforeUpdate'>) => {
  ctx.input.rejection_title = await ctx.text('title', { request: ctx.previous.request_number! });
};

/**
 * Rule 8 for the lines of a request, their numbers and the base unit they are kept in, which a line without an item does not have. The base quantity is
 * not written here: Submit computes it (rule 46).
 */
export const requestLineSaved = async (ctx: HookContext<'erp_purchase_request_line', Saves>) => {
  const taken = await lineOfDraft(ctx, PURCHASE_REQUEST, CAN_WAIT); // ⛔ The request is taken first.
  if (!taken || ctx.event === 'beforeDelete') return;
  const { line, before, byPerson } = taken;
  const { input } = ctx;
  if (byPerson && before?.item_set && line.item !== before.item) input.item_set = false;
  const item = line.item ? await ctx.api.object('erp_item').findOne({ where: { id: line.item } }) : undefined;
  if (item) {
    line.unit ||= item.base_unit;
    await refuseUnitEntered(ctx, line, item);
    Object.assign(input, { base_unit: item.base_unit, unit: line.unit });
  } else {
    // The platform knows all codes, and would name them all: a word such as "box" gets an answer that helps.
    if (byPerson && input.unit && !(await isUnitCode(ctx, input.unit)))
      throw { code: 'UNIT_NOT_OF_ITEM', reason: 'no_item', params: { unit: String(input.unit), line: String(line.line_number) } };
    input.base_unit = null;
  }
};

/** Rule 25a for a line that comes back from the recycle bin: it is kept in the base unit that its item has by now. */
export const requestLineRestored = (ctx: HookContext<'erp_purchase_request_line', 'afterRestore'>) => asSavedAgain(ctx, requestLineSaved);
