import type { RefusalCode } from '../posting/refusals.js';

/**
 * Rules 274 and 275 of docs/stages/05/design.md: what goes to a supplier and comes back as it went. **Card 8 of stage 5 owns this file.** Its texts do nothing yet, and
 * each is called already from where it belongs. What a text refuses with goes on the list beside it, which its caller declares.
 */

/** Of the hook of an issue or a return. */
export const SENT_ISSUE_REFUSALS = ['NOT_BUILT_YET'] satisfies RefusalCode[];
/**
 * Behind `issueAsSaved`, for a person, with the `order` it is for: the operation has to be one of that order and an outside one, and the first has no pieces.
 * Until that is written nobody enters an operation or pieces: nothing would check them, and they would be counted as sent afterwards.
 */
export const outsideOnIssue = `
      const { work_order_operation, pieces_quantity } = { ...before, ...ctx.input };
      if (work_order_operation || Number(pieces_quantity || 0)) throw { code: 'NOT_BUILT_YET' };
`;

/** For the hooks of a line of a bill and of a material: `takenByHand(object, operation)`, whether a material of this operation is *by hand* when nobody says how. */
export const TAKEN_BY_HAND = `
const takenByHand = async (object, operation) => false;
`;

/**
 * Rule 274, in the hook of an operation, behind what makes it an outside one, with `line` as a person saves it and `before` as it was: when a service is named where there was none, its
 * materials that are taken *when reported* are set to *by hand*, but not those that rule 107 keeps. Not for a new operation that comes with its service.
 */
export const serviceNamed = (materials: 'erp_bill_of_materials_line' | 'erp_work_order_material') => `
      // ${materials}: card 8 of stage 5
`;

/**
 * For Issue on a work order: `issuedHere(material, operations)`, whether it hands out this material, or Send does, and `goesWithSend(materials, operations, items)`,
 * the others that are still needed, as texts like 'HANGER (20 Coat)'. Issue names them in its answer and in its refusal (rule 112).
 */
export const ISSUED_HERE = `
const issuedHere = (material, operations) => true;
const goesWithSend = (materials, operations, items) => [];
`;

/** Of Post and Reverse of issues and returns, and of those of production reports. */
export const SENT_REFUSALS = [] satisfies RefusalCode[];
/**
 * Behind the posting routine, `WORK_ORDERS`, `ORDER_NUMBERS` and what gives `titleOf`. The work order is held, and `now` has it with its operations.
 *
 * - `piecesToMove(issue, now)`: what Post of an issue or a return asks of its pieces. Answers them as a whole number: with some, a document may have no lines.
 * - `refusePiecesBack(issue, now)`: what Reverse of one asks.
 * - `refuseSentBefore(report, now)`: Reverse of the report of an operation, for the pieces that were sent for the next one. The counts are already without it.
 * - `sentChanges(now)`: what *sent* and *at the supplier since* of the operations become, for `writeNumbers`. Called while the document's status is new and *processed*
 *   is on the operations. ⛔ It puts them on the operations of `now` too, because `numbersOf` works out after it what follows from them.
 */
export const SENT = `
const piecesToMove = async (issue, now) => 0;
const refusePiecesBack = async (issue, now) => {};
const refuseSentBefore = async (report, now) => {};
const sentChanges = async (now) => [];
`;

/** For Release: more was sent than the operation before has passed on, as the operations are now. Findings as `outsideFindings` gives them. */
export const SENT_FINDINGS = `
const sentFindings = (operations, product) => [];
`;
