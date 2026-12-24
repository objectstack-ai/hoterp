import type { PostingRow, Taken } from '../posting/posting.js';
import type { Material, Operation, WorkOrder } from './work-orders.js';

/**
 * Rule 116 of docs/stages/04/design.md: what a report takes by itself. The source text goes behind the posting routine and `WORK_ORDERS`, in front of Report
 * and of Post of a report. ⛔ Never copy it by hand. **Card 7 writes these functions**, with this signature or with one it says why.
 *
 * The posting routine knows how much is there: give it each row with `up_to`, and its `check` gets how much every one took and what could have gone out at most
 * (src/posting/posting.ts). A report that is refused for missing materials is refused there, with MATERIALS_MISSING and the pieces from `piecesFor`.
 */
export interface ReportTakes {
  /**
   * What the report has to take, in the order of the lines: of each material of its operation that is taken when reported, required × processed ÷ to make,
   * rounded up, less what was taken. A material without an operation belongs to the first reported one. `report` has the pieces of this report alone, and
   * `operation` those before it. Nothing for a material of which nothing is missing.
   */
  whatReportTakes(now: { order: WorkOrder; operation: Operation; operations: Operation[]; materials: Material[]; report: Pieces; decimals: Map<string, number> }): {
    material: Material;
    quantity: number;
  }[];
  /** Its rows for the posting routine: reason *used in making*, the report as the source, and the material's line and line number. */
  rowsOfTaken(takes: { material: Material; quantity: number }[], report: { id: string; report_number: string; date: string }): PostingRow[];
  /** The most pieces, good and scrapped, that this report could have with every material taken in full. `taken` has what could go out of each place. */
  piecesFor(now: { order: WorkOrder; operation: Operation; operations: Operation[]; materials: Material[]; decimals: Map<string, number> }, taken: Taken[]): number;
}
export interface Pieces {
  good_quantity: number;
  scrapped_quantity: number;
}

export const REPORT_TAKES = `
const whatReportTakes = (now) => { throw { code: 'NOT_BUILT_YET' }; };
const rowsOfTaken = (takes, report) => { throw { code: 'NOT_BUILT_YET' }; };
const piecesFor = (now, taken) => { throw { code: 'NOT_BUILT_YET' }; };
`;
