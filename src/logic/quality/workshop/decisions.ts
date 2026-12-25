import type { Ctx } from '../../context.js';
import type { Deciding } from '../held-goods.js';

/**
 * The decisions about pieces that are held at an operation: the last column of rule 213 of docs/stages/06-quality/design.md. Four buttons of held-goods.ts hand every hold that
 * names an operation to it, with what they have read; *Return to Supplier* and *Rework* refuse such a hold.
 *
 * ⛔ Empty: **the card of the decisions** writes it, together with *Take Back* (src/actions/held-pieces.action.ts). In the order of writes: the report, by `takeSource`; the work
 * order, which must be released; the inspection that made the hold, for *Good after All*; the hold; the balance of the product, when pieces of the last operation come in.
 */
export const decideOnPieces = async (_ctx: Ctx, _decision: 'good_after_all' | 'use_as_is' | 'inspect_again' | 'scrap', _begun: Deciding): Promise<any> => {
  throw { code: 'NOT_BUILT_YET' };
};
