import { expect } from 'vitest';
import type { Role } from '../../fixtures/stock-company';
import type { Answer, User } from '../../kit/app';
import { openWorkshop, type MachineCode, type PlanOf, type Workshop } from '../workshop';

type By = Role | User;
type Params = Record<string, unknown>;
export const JOB = 'erp_maintenance_job';
export const STEP = 'erp_maintenance_job_step';
/** A day as the app answers it, or as PostgreSQL does. */
export const dayOf = (value: unknown) => (value == null ? null : value instanceof Date ? value.toLocaleDateString('sv') : String(value).slice(0, 10));
export const momentOf = (value: unknown) => (value == null ? null : Number(new Date(value as string)));
/** An answer that is a refusal with this code. The numbers and names in its message are checked where they matter. */
export const refused = (code: string, message?: string) => expect.objectContaining({ ok: false, code, ...(message ? { message: expect.stringContaining(message) } : {}) });

/** The buttons of a job as the examples speak of them. A technician presses them unless someone else is named. */
export const pressing = (room: Workshop) => {
  const one = async (object: string, id: string) => (await room.rows(object, { id }))[0];
  const press = (action: string) => (job: string, params: Params = {}, by: By = 'technician') => room.press(JOB, action, job, by, params);
  return {
    one,
    report: (machine: MachineCode, params: Params = {}, by: By = 'employee') =>
      room.press('erp_equipment', 'erp_report_maintenance_fault', room.idOf(machine), by, { what: 'It rattles', ...params }),
    start: press('erp_start_maintenance'),
    finish: press('erp_finish_maintenance'),
    cancel: (job: string, params: Params = {}, by: By = 'maintenanceManager') => room.press(JOB, 'erp_cancel_maintenance', job, by, { reason: 'Not needed', ...params }),
    reopen: (job: string, by: By = 'maintenanceManager') => room.press(JOB, 'erp_reopen_maintenance', job, by),
    enterCost: (job: string, outside_cost: unknown, by: By = 'maintenanceManager') => room.press(JOB, 'erp_enter_maintenance_cost', job, by, { outside_cost }),
    /** Writes on a step of a job, by the place it has in the list. */
    async setStep(job: string, place: number, values: Params, by: By = 'technician') {
      return room.call(by, 'PATCH', `/data/${STEP}/${(await room.stepsOf(JOB, job))[place].id}`, values);
    },
    change: (object: string, id: string, values: Params, by: By = 'maintenanceManager') => room.call(by, 'PATCH', `/data/${object}/${id}`, values),
    activate: (machine: MachineCode, active: boolean) => room.call('maintenanceManager', 'PATCH', `/data/erp_equipment/${room.idOf(machine)}`, { active }),
    /** What a job says of itself, with the machine by its code. */
    async jobOf(id: string) {
      const { job_number, status, kind, subject, assigned_to, found_by, plan, reported_by, overdue, cancelled_when_due, cancellation_reason, machine_stands_still, ...job } = await one(JOB, id);
      return {
        job_number, status, kind, subject, assigned_to, found_by, plan, reported_by, overdue, cancelled_when_due, cancellation_reason, machine_stands_still,
        equipment: room.codeOf(job.equipment), done_on: dayOf(job.done_on), due_on: dayOf(job.due_on), planned_for: dayOf(job.planned_for), cancelled_on: dayOf(job.cancelled_on),
        started_at: momentOf(job.started_at),
      };
    },
    /** The steps of a job, as the examples write them. */
    stepsAre: async (job: string) => (await room.stepsOf(JOB, job)).map(({ what, result, note, copied, repair }) => ({ what, result, note, copied: Boolean(copied), repair })),
    /** What a plan says it is next due, and was last done. */
    async due(plan: string) {
      const { next_due_on, last_done_on } = await one('erp_maintenance_plan', plan);
      return { next: dayOf(next_due_on), last: dayOf(last_done_on) };
    },
    /** The jobs of a plan in the order they were made. */
    jobsOf: async (plan: string) => (await room.rows(JOB, { plan })).sort((a, b) => a.plan_job_number - b.plan_job_number).map(({ id }) => id as string),
    /** Presses Make Job Now, and answers the job. */
    async makeNow(plan: string) {
      const answer = await room.press('erp_maintenance_plan', 'erp_make_maintenance_job_now', plan, 'technician');
      expect(answer, answer.message).toMatchObject({ ok: true });
      return (await room.rows(JOB, { plan })).sort((a, b) => b.plan_job_number - a.plan_job_number)[0].id as string;
    },
    ofLift: (plan: Partial<PlanOf> = {}) => room.plan({ machine: 'LIFT', ...plan }),
  };
};
export const allowed = (answer: Answer) => {
  expect(answer, `${answer.code} ${answer.message}`).toMatchObject({ ok: true });
  return answer.data;
};

/** The workshop in this process, on an empty database, with the maintenance check. */
export const openJobs = async (...app: Parameters<typeof openWorkshop>) => {
  process.env.OS_AUTOMATION_SCHEDULED_WORK_ENABLED = 'true'; // without it no job runs; the deployment files set it
  const room = await openWorkshop(...app);
  return {
    ...room,
    ...pressing(room as unknown as Workshop),
    /** What happens every hour. Answers the jobs it has made. */
    async check() {
      const before = new Set((await room.rows(JOB)).map(({ id }) => id));
      await room.stack.kernel.getService<any>('job').trigger('erp_check_maintenance');
      expect((await room.rows('sys_job_run', { job_name: 'erp_check_maintenance' })).filter(({ status }) => status !== 'success')).toEqual([]);
      return (await room.rows(JOB)).filter(({ id }) => !before.has(id)).map(({ id }) => id as string);
    },
    /** Uploads a file as this person, and answers its id. */
    async upload(by: Role, name: string, mimeType: string) {
      const { fileId, uploadUrl, method, headers } = allowed(await room.call(by, 'POST', '/storage/upload/presigned', { filename: name, mimeType, size: 4 }));
      const { pathname, search } = new URL(uploadUrl, 'http://localhost');
      const put = await room.stack.raw(pathname + search, { method, headers: { authorization: `Bearer ${room.tokens[by]}`, ...headers }, body: 'file' });
      expect(put.ok, await put.text()).toBe(true);
      allowed(await room.call(by, 'POST', '/storage/upload/complete', { fileId }));
      return fileId as string;
    },
  };
};
export type Jobs = Awaited<ReturnType<typeof openJobs>>;
