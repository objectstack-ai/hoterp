/**
 * How the bodies of quality that are still texts take a row. The same as src/logic/locks.ts, which says why and in which order; `machineOf` is in
 * src/logic/maintenance/machines.ts. test/shared-code.test.ts holds them together. ⛔ Never copy it by hand.
 */
export const LOCKS = `
/** Takes a row and answers it as it is then, or null when it is gone. 'field' is the one that decides what may be done: 'active' of a machine or a plan, 'status' of a job. */
const take = async (object, id, field) => {
  const Rows = ctx.api.object(object);
  for (let tries = 1; tries <= 100; tries++) {
    const row = await Rows.findOne({ where: { id }, fields: ['id', field] });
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
