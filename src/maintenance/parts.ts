/** Rules 172 and 173 of docs/stages/06-equipment/design.md in the hooks that several cards share. **Card 6 writes these texts.** */

/**
 * For the hook of a stock movement: one that names a job has the job's machine (rule 173). It comes before the hook empties what the movement has no use for. The
 * movement is as it will be in `movement`; what this changes goes into that and into `ctx.input`.
 */
export const machineOfMovement = `
      // Still to come, by card 6 of stage 6E-1: the machine of the job.
`;

/**
 * For the hook of a job's part, after `itemOfPart`, before insert, update and delete: a part that has been asked for is neither changed nor deleted (PART_ASKED_FOR), any
 * other may be, also one from the plan. ⛔ Its place may change all the same: the grid numbers every row again when one is added, deleted or dragged. Its quantity
 * follows rule 1.
 */
export const partOfJob = `
      // Still to come, by card 6: PART_ASKED_FOR, and rule 1 for the quantity.
`;
/** For the hook of a plan's part, after `itemOfPart`: its quantity follows rule 1 too. */
export const partOfPlan = `
      // Still to come, by card 6: rule 1 for the quantity.
`;

/**
 * For the hook of a movement's line, before it is deleted: the parts that were asked for with it can be asked for again (rule 172). It is written and not a card's.
 * The platform would empty the link by itself, but with the rights of whoever deletes the line, and a stock clerk may not change a job.
 */
export const partsOfDeletedLine = `
        await ctx.api.object('erp_maintenance_job_part').update({ movement_line: null }, { multi: true, where: { movement_line: ctx.previous.id } });
`;
