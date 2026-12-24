/**
 * Rules 151, 155, 156, 159 and 161 of docs/stages/06-equipment/design.md in the hooks that several cards share. **Card 3 writes these texts**, each behind `LOCKS`,
 * and those that need it put `DUE` in front of theirs.
 */

/**
 * For the hook of a plan, before insert, update and delete: *next due* follows a change at once (rule 161), and a plan with jobs is not deleted (PLAN_KEEPS_JOBS).
 * A new plan takes its machine first, so that a machine that is deleted at the same moment is not left with one.
 */
export const planSaved = `
      // Still to come, by card 3: next due on and last done on, and PLAN_KEEPS_JOBS.
`;

/**
 * For the hooks of a plan's steps and parts, **after** insert, with the new line in `ctx.result`: at most 100 steps and 50 parts (PLAN_TOO_LONG). It counts the lines
 * that are there, so a deleted line leaves room; ⛔ never the places given. Before the insert the rows of one import do not see each other, afterwards they do.
 * What is thrown here takes the row back.
 */
export const roomOnPlan = (lines: 'steps' | 'parts') => `
      // Still to come, by card 3: PLAN_TOO_LONG for ${lines}.
`;

/** For the hook of a machine that is made inactive, before update: not while it has an unfinished job (MACHINE_HAS_JOBS). It takes the machine first. */
export const machineRests = `
      // Still to come, by card 3: MACHINE_HAS_JOBS.
`;

/**
 * For the hook of every new job, before insert: takes the machine, then the plan if there is one, both only if they are active, and only then looks for an unfinished
 * job of the plan and fills in what the job takes over (rule 159). The check makes a job only if the plan is still due as it is read here.
 */
export const jobOfPlan = `
      // Still to come, by card 3: MACHINE_INACTIVE, PLAN_INACTIVE, PLAN_HAS_JOB, PLAN_NOT_DUE, and the fields that come from the plan.
`;
/** For the hook of every new job, after insert: its steps and its parts are those of the plan, with `copied: true` and the places they have there. */
export const linesOfPlan = `
      // Still to come, by card 3: the steps and parts of the plan.
`;
