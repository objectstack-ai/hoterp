import type { LineHook } from '../context.js';
import { needCompanyCurrency } from '../exchange-rates.js';
import { documentAndParty, isEmpty, takesFromParty } from '../orders/parties.js';

/**
 * For the hook of a bill or a payment, on insert and update, after `draftOnly`: the document as it will be, its customer or supplier, and the currency of the company. Undefined when the document is
 * deleted, or when an action changes it.
 *
 * - While the company has no currency, none is saved (rule 93 of docs/stages/03/design.md).
 * - **Currency**, when it is empty: that of the customer or supplier, else the company's.
 * - With lines it stays (rule 94): a form fills in the currency of the customer or supplier that is chosen, also when the one that was there is chosen again, but the lines keep their prices. Any
 *   other currency is refused from the first line on, also when that was deleted again: of a bill in `billSaved`, of a payment by the platform.
 *
 * PLATFORM-GAP: `lookupAutofill` has no condition, so the form shows the other currency until the document is saved.
 */
export const moneyAndParty = async (ctx: LineHook, before: any, kind: 'customer' | 'supplier') => {
  if (!takesFromParty(ctx)) return undefined;
  const ofCompany = await needCompanyCurrency(ctx);
  const { next, party } = await documentAndParty(ctx, before, kind);
  if (before && before.last_line_number > 0 && party && next.currency !== before.currency && (next.currency || null) === (party.currency || null))
    ctx.input.currency = next.currency = before.currency;
  if (party && isEmpty(next.currency)) next.currency = ctx.input.currency = isEmpty(party.currency) ? ofCompany : party.currency;
  return { next, party, ofCompany };
};
