/** What docs/stages/06-equipment/design.md says under *Document states* and in rules 164 and 165 about the steps of a job. */

/**
 * For the hook of a job's step, after `lineOf`, before insert, update and delete: a step that a person added may be deleted while the job is unfinished. One that the system put
 * there (`copied`) stays, and so does one that has gone into a repair (STEP_STAYS). Its words are kept by the field itself,
 * and its place may change, because the grid numbers every row again when one is added, deleted or dragged.
 */
export const stepOfJob = `
      if (ctx.event === 'beforeDelete' && byPerson && (before.copied || before.repair)) {
        const repair = before.repair && (await ctx.api.object('erp_maintenance_job').findOne({ where: { id: before.repair }, fields: ['id', 'job_number'] }));
        const reason = repair ? { reason: 'repair' } : on && on.found_by ? { reason: 'to_repair' } : {};
        throw { code: 'STEP_STAYS', ...reason, params: { step: before.what, repair: repair ? repair.job_number : null } };
      }
`;

/** For Finish, behind the text that the buttons of a job have in common (`job-buttons.ts`). ⛔ Never copy it by hand. */
export const STEPS_OF_JOB = `
const Steps = ctx.api.object('erp_maintenance_job_step');
/** All steps of a job, in the order of the list. */
const stepsOf = async (maintenance_job) => {
  const steps = [];
  for (let some; !some || some.length === 500; steps.push(...some))
    some = await Steps.find({ where: { maintenance_job, id: { $gt: some ? some[some.length - 1].id : '' } }, orderBy: [{ field: 'id', order: 'asc' }], limit: 500 });
  return steps.sort((a, b) => a.position - b.position);
};
/** Rule 164: what the steps still lack, as reasons of JOB_INCOMPLETE. */
const missingOnSteps = (steps) => {
  const named = (some) => ({ steps: some.map((step) => (Number(step.position) + 1) + '. ' + step.what).join(', ') });
  const without = steps.filter(({ result }) => !result);
  const silent = steps.filter(({ result, note }) => ['put_right', 'not_ok'].includes(result) && isEmpty(note));
  return [
    ...(without.length ? [{ reason: 'result', params: named(without) }] : []),
    ...(silent.length ? [{ reason: 'note', params: named(silent) }] : []),
  ];
};
/**
 * Rule 165: one repair for the steps that are not OK and never went into one, with their words and notes and no results. Answers it, or null. It is planned for
 * today by the default of the field, and the hooks of a new job say whether its machine stands still.
 */
const repairOf = async (job, machine, steps) => {
  const broken = steps.filter(({ result, repair }) => result === 'not_ok' && !repair);
  if (!broken.length) return null;
  const repair = await Jobs.insert({
    kind: 'repair', equipment: machine.id, subject: broken[0].what, found_by: job.id, reported_by: ctx.user.id, reported_at: new Date().toISOString(),
    assigned_to: job.assigned_to || machine.responsible, last_step: broken.length,
  });
  for (let i = 0; i < broken.length; i += 100)
    await Steps.insert(broken.slice(i, i + 100).map(({ what, note }, j) => ({ maintenance_job: repair.id, position: i + j, what, note, copied: true })));
  // One at a time: a condition over many would reach the steps that were there before too.
  for (const { id } of broken) await Steps.update({ id, repair: repair.id });
  return repair;
};
`;
