import type { ActionContext } from '@objectstack/spec/ui';
import { takeMachine } from '../locks.js';
import { refuseUnseen } from '../pressed.js';
import { standsStillFrom } from './job-buttons.js';
import { machineOf, UNFINISHED } from './machines.js';

type Input = { what: string; picture?: string | null; stands_still?: boolean | null; since?: string | null };
/**
 * Rule 162. An action is not checked for the files that its parameters name, so it looks the picture up: it has to be one that the caller uploaded. Whoever reported something is known
 * from here on, and the answer says who the repair went to, because no notice rings that person's phone.
 */
export const reportFault = async (input: Input, ctx: ActionContext<'erp_equipment', Input>) => {
  refuseUnseen(ctx);
  if (input.picture) {
    const file = await ctx.api.object('sys_file').findOne({ where: { id: input.picture }, fields: ['id', 'owner_id'] });
    if (!file || file.owner_id !== ctx.user.id) throw { code: 'PICTURE_NOT_FOUND' };
  }
  return ctx.api.transaction(async () => {
    const Jobs = ctx.api.object('erp_maintenance_job');
    const machine = await takeMachine(ctx, ctx.recordId);
    if (!machine) throw { code: 'DOCUMENT_NOT_FOUND' };
    if (!machine.active) throw { code: 'MACHINE_INACTIVE', reason: 'report', params: { machine: machineOf(machine) } };
    if (input.since && !input.stands_still) throw { code: 'TIME_WITHOUT_ANSWER', params: { machine: machineOf(machine) } };
    const now = new Date().toISOString();
    const standstill = input.stands_still ? await standsStillFrom(ctx, machine, { since: input.since, cause: 'breakdown' }) : null;
    const others = await Jobs.find({
      where: { equipment: machine.id, kind: 'repair', status: { $in: UNFINISHED } }, orderBy: [{ field: 'job_number', order: 'asc' }], fields: ['job_number'], limit: 1000,
    });
    const job = await Jobs.insert({
      kind: 'repair', equipment: machine.id, subject: input.what, picture: input.picture || null, reported_by: ctx.user.id, reported_at: now, assigned_to: machine.responsible,
    });
    if (standstill) await standstill.ofJob(job.id);
    const responsible = await ctx.api.object('sys_user').findOne({ where: { id: machine.responsible }, fields: ['id', 'name'] });
    return {
      id: job.id, job_number: job.job_number, responsible: responsible!.name,
      ...(others.length ? { outcome: 'others', others: others.map(({ job_number }) => job_number).join(', ') } : {}),
    };
  }, { require: true });
};
