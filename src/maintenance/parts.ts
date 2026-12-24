/** Rules 172 and 173 of docs/stages/06-equipment/design.md in the hooks that several cards share. Card 6 of part 6E-1 owns these texts. */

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
 * After `itemOfPart`: rule 1 for the quantity, of which the object itself refuses the sixth decimal, and a part is a stock item. Whether the item can be handed out in
 * this quantity (rule 2) is seen when its issue is posted.
 */
const PART = `
      if (item) {
        const params = { line: String(line.line_number), item: item.code };
        if (item.kind === 'service' && line.item !== before?.item) throw { code: 'SERVICE_NOT_IN_STOCK', reason: 'line', params };
        if (line.quantity != null && !(Number(line.quantity) > 0)) throw { code: 'QUANTITY_NOT_ABOVE_ZERO', params };
      }
`;

/**
 * `holdsPartOf(job, movement)`, for the movement whose line a part of that job names, or nothing: the part counts as asked for (rule 172). A draft that was pointed at
 * another job, that names none any more or that became a transfer holds it no longer. The source text goes into the hook of a part and into Ask for Parts.
 */
export const HOLDS_PART_OF = `
const holdsPartOf = (job, movement) =>
  Boolean(movement) && movement.status !== 'reversed' && movement.movement_type === 'issue' && movement.maintenance_job === job;
`;

/**
 * For the hook of a job's part, after `itemOfPart`, before insert, update and delete: a part that has been asked for is neither changed nor deleted (PART_ASKED_FOR), any
 * other may be, also one from the plan. ⛔ Its place may change all the same: the grid numbers every row again when one is added, deleted or dragged. Its quantity
 * follows rule 1.
 *
 * It has been asked for while the line it names is there and the movement of that holds it. What a person changes has taken the job by now, and so does Ask for
 * Parts, so nobody asks for a part that is being changed. ⛔ `ctx.input` is not looked at for what changes: the grid may send a field that stays as it is.
 */
export const partOfJob = `
      ${HOLDS_PART_OF}
      const partChanges = ctx.event === 'beforeDelete' || (before && (
        line.item !== before.item || Number(line.quantity) !== Number(before.quantity) || (before.unit && line.unit !== before.unit)));
      if (byPerson && partChanges && before.movement_line) {
        const asked = await ctx.api.object('erp_stock_movement_line').findOne({ where: { id: before.movement_line } });
        const movement = asked && (await ctx.api.object('erp_stock_movement').findOne({ where: { id: asked.stock_movement } }));
        if (holdsPartOf(before.maintenance_job, movement)) {
          const { code } = await ctx.api.object('erp_item').findOne({ where: { id: before.item } });
          const params = { line: String(Number(before.position) + 1), item: code, document: movement.movement_number };
          throw { code: 'PART_ASKED_FOR', ...(movement.status === 'draft' ? {} : { reason: 'handed_out' }), params };
        }
      }
${PART}`;
/** For the hook of a plan's part, after `itemOfPart`: its quantity follows rule 1 too. */
export const partOfPlan = PART;

/**
 * For the hook of a movement's line, before it is deleted: the parts that were asked for with it can be asked for again (rule 172). It is written and not a card's.
 * The platform would empty the link by itself, but with the rights of whoever deletes the line, and a stock clerk may not change a job.
 */
export const partsOfDeletedLine = `
        await ctx.api.object('erp_maintenance_job_part').update({ movement_line: null, asked_document: null }, { multi: true, where: { movement_line: ctx.previous.id } });
`;
