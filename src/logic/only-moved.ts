/** The reasons of goods that only changed their place: to another warehouse, or to another shelf of the same one (rule 384 of docs/stages/07/design.md). They have no value of their own. */
const ONLY_MOVED = ['transfer' as const, 'moved_within' as const];
export const isOnlyMoved = (reason: unknown) => ONLY_MOVED.some((one) => one === reason);
export const NOT_MOVED_WITHIN = { reason: { $nin: ONLY_MOVED } };
