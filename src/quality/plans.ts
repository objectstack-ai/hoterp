/**
 * What rule 201 of docs/stages/06-quality/design.md asks of a plan and of all its checks together. Source texts for the hooks in
 * src/hooks/inspection-plan.hook.ts. ⛔ Card 3 writes them, and nothing but them: `planSaved` and `roomForChecks`.
 */

/**
 * For the hook of a plan, after `QUALITY_LOCKS`, before update and delete. An item takes its plan by the same lock, so nobody sets one that is being made inactive.
 * Still to come: a plan that an item names stays active and is not deleted (INSPECTION_PLAN_IN_USE), and neither is one that has inspections (INSPECTION_PLAN_KEPT).
 */
export const planSaved = `
`;

/** For the hook of a check, after insert and update: at most 50 checks, and 200 rows to fill in (INSPECTION_PLAN_FULL). `ctx.result` is the check. Still to come. */
export const roomForChecks = `
`;
