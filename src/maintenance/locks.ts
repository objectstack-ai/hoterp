/**
 * How the bodies of maintenance take a row before they read what depends on it (docs/stages/06-equipment/design.md, *Order of writes*). The source text goes in
 * front of every body that needs it, because a body cannot import. ⛔ Never copy it by hand.
 *
 * `take` writes a field as it is, on condition that it still is so. That write waits for whoever holds the row, and from then on nobody else changes it before
 * this transaction ends. ⛔ So read the row again only as `take` answers it. Inside a transaction only: a hook runs in that of the write, an action opens one,
 * and in the body of a job there is none (objectstack-ai/objectstack#44521).
 *
 * ⛔ **In this order: machine, job, plan, then all else.** Nobody waits for a machine while holding a job or a plan. Whatever begins or ends a standstill holds the
 * machine and writes to every unfinished job of it, so a Finish that took its job first met it halfway, and the database ended one of the two: 78 of 160 presses
 * (docs/stages/06-equipment/trials.md). The machine of a job or a plan never changes, so read it before anything is taken: an action finds it in `ctx.record`.
 * What a person changes on a job, a step or a part takes the job alone.
 */
export const LOCKS = `
/** Takes a row and answers it as it is then, or null when it is gone. 'field' is the one that decides what may be done: 'active' of a machine or a plan, 'status' of a job. */
const take = async (object, id, field) => {
  const Rows = ctx.api.object(object);
  for (let tries = 1; tries <= 100; tries++) {
    const row = await Rows.findOne({ where: { id } });
    if (!row) return null;
    const taken = await Rows.update({ [field]: row[field] }, { multi: true, where: { id, [field]: row[field] } });
    if (taken === 1) return Rows.findOne({ where: { id } });
  }
  throw { code: 'DOCUMENT_BUSY', params: { document: 'this record' } };
};
const takeMachine = (id) => take('erp_equipment', id, 'active');
const takeJob = (id) => take('erp_maintenance_job', id, 'status');
const takePlan = (id) => take('erp_maintenance_plan', id, 'active');
/** What messages call a machine. */
const machineOf = ({ name, code }) => name + ' (' + code + ')';
`;
