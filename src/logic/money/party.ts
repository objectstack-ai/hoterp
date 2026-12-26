import type { LineHook } from '../context.js';
import { needCompanyCurrency } from '../exchange-rates.js';
import { currencyStaysWithLines, documentAndParty, isEmpty, takesFromParty } from '../orders/parties.js';

/**
 * For the hook of a bill or a payment, on insert and update, after `draftOnly`: the document as it will be, its customer or supplier, and the currency of the company. Undefined when the document is
 * deleted, or when an action changes it.
 *
 * - While the company has no currency, none is saved (rule 93 of docs/stages/03/design.md).
 * - **Currency**, when it is empty: that of the customer or supplier, else the company's.
 * - With lines it stays (rule 94): `currencyStaysWithLines`.
 */
export const moneyAndParty = async (ctx: LineHook, before: any, kind: 'customer' | 'supplier') => {
  if (!takesFromParty(ctx)) return undefined;
  const ofCompany = await needCompanyCurrency(ctx);
  const { next, party } = await documentAndParty(ctx, before, kind);
  currencyStaysWithLines(ctx, before, next, party);
  if (party && isEmpty(next.currency)) next.currency = ctx.input.currency = isEmpty(party.currency) ? ofCompany : party.currency;
  return { next, party, ofCompany };
};
