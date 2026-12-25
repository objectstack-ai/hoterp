/**
 * What the reversal of a report does with everything that came of its good pieces: rule 211 of docs/stages/06-quality/design.md, *Reversing the report*. The source text goes in
 * front of the body of *Reverse* (src/actions/production-reports.action.ts), which calls it. ⛔ Never copy it by hand.
 *
 * ⛔ Empty: **the card of the reversal** writes it. What brought pieces into stock needs nothing here: those rows name the report, so *Reverse* finds them with its own.
 */
export interface EndOfPieces {
  /**
   * Takes the inspections that name this report, then its holds, each sorted by id, and cancels what is not done of them. It is called when the report and its order are held, and
   * before the balances. Answers, as whole numbers, what of the report's good pieces waited, what was held, and what a decision had scrapped: *Reverse* takes these off the numbers
   * of the operation.
   */
  endPiecesOf(report: Record<string, any>): Promise<{ to_inspect: number; held: number; scrapped: number }>;
}

export const END_OF_PIECES = `
const endPiecesOf = async () => ({ to_inspect: 0, held: 0, scrapped: 0 });
`;
