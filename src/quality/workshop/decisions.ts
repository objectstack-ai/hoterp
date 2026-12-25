/**
 * The decisions about pieces that are held at an operation: the last column of rule 213 of docs/stages/06-quality/design.md. The source text goes behind `DECIDE`
 * (src/actions/held-goods.action.ts), whose names it uses. Four buttons hand every hold that names an operation to it; *Return to Supplier* and *Rework* refuse such a hold.
 * ⛔ Never copy it by hand.
 *
 * ⛔ Empty: **the card of the decisions** writes it, together with *Take Back* (src/actions/held-pieces.action.ts). In the order of writes: the report, by `takeSource`; the work
 * order, which must be released; the inspection that made the hold, for *Good after All*; the hold; the balance of the product, when pieces of the last operation come in.
 */
export interface DecideOnPieces {
  decideOnPieces(decision: 'good_after_all' | 'use_as_is' | 'inspect_again' | 'scrap'): Promise<unknown>;
}

export const DECIDE_ON_PIECES = `
const decideOnPieces = async () => { throw { code: 'NOT_BUILT_YET' }; };
`;
