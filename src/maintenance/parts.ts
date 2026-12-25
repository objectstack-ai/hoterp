/** Rules 172 and 173 of docs/stages/06-equipment/design.md in the hooks of a stock movement and its lines, which are still texts. The parts themselves: src/logic/maintenance/parts.ts. */

/**
 * For the hook of a stock movement: one that names a job has the job's machine (rule 173). It comes before the hook empties what the movement has no use for. The
 * movement is as it will be in `movement`; what this changes goes into that and into `ctx.input`.
 *
 * `ctx.previous` was read before the hook waited for the row. One who enters a job while another enters a machine would otherwise leave the job of one machine with
 * the name of another. The machine of a job never changes, so the job is not taken.
 */
export const machineOfMovement = `
      if (id) Object.assign(movement, await ctx.api.object('erp_stock_movement').findOne({ where: { id } }), ctx.input);
      if (movement.maintenance_job) {
        const job = await ctx.api.object('erp_maintenance_job').findOne({ where: { id: movement.maintenance_job } });
        // The platform refuses a job that does not exist.
        if (job && movement.equipment !== job.equipment) movement.equipment = ctx.input.equipment = job.equipment;
      }
`;

/**
 * For the hook of a movement's line, before it is deleted: the parts that were asked for with it can be asked for again (rule 172). It is written and not a card's.
 * The platform would empty the link by itself, but with the rights of whoever deletes the line, and a stock clerk may not change a job.
 */
export const partsOfDeletedLine = `
        await ctx.api.object('erp_maintenance_job_part').update({ movement_line: null, asked_document: null }, { multi: true, where: { movement_line: ctx.previous.id } });
`;
