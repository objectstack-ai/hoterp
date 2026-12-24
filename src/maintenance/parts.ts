/** Rules 172 and 173 of docs/stages/06-equipment/design.md in the hooks that several cards share. **Card 6 writes these texts.** */

/**
 * For the hook of a stock movement: one that names a job has the job's machine (rule 173). It comes before the hook empties what the movement has no use for. The
 * movement is as it will be in `movement`; what this changes goes into that and into `ctx.input`.
 */
export const machineOfMovement = `
      // Still to come, by card 6 of stage 6E-1: the machine of the job.
`;

/** For the hook of a job's part, after `itemOfPart`: a part that has been asked for stays as it is (PART_ASKED_FOR), and its quantity follows rule 1. */
export const partOfJob = `
      // Still to come, by card 6: PART_ASKED_FOR, and rule 1 for the quantity.
`;
/** For the hook of a plan's part, after `itemOfPart`: its quantity follows rule 1 too. */
export const partOfPlan = `
      // Still to come, by card 6: rule 1 for the quantity.
`;
