import { LOCKS } from '../maintenance/locks.js';

/**
 * How the bodies of this part take a row before they read what depends on it, by *Order of writes* of docs/stages/06-quality/design.md. The source text goes in
 * front of every body that needs it. ⛔ Never copy it by hand, and read src/maintenance/locks.ts, which says what `take` does, first.
 *
 * ⛔ **In this order: the source; its orders; inspections, then holds, each sorted by id; the balance rows, by the posting routine; then all else.** Whoever reverses
 * the receipt or the return begins with that row too, so a Finish and a reversal never see half of each other. What an inspection or a hold came from never changes,
 * so read it before anything is taken: an action finds it in `ctx.record`.
 */
export const QUALITY_LOCKS = `${LOCKS}
const takeInspectionPlan = (id) => take('erp_inspection_plan', id, 'active');
const takeInspection = (id) => take('erp_inspection', id, 'status');
const takeHold = (id) => take('erp_hold', id, 'status');
/** The document that the goods of an inspection or a hold came with, or null: goods that were inspected or put aside by hand have none. */
const takeSource = ({ source_object, source_record }) => (source_record ? take(source_object, source_record, 'status') : null);
`;
