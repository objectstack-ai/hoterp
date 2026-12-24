import { expect } from 'vitest';
import type { Role } from '../../fixtures/stock-company';
import type { User } from '../../kit/app';
import { openWorkshop, type MachineCode, type Workshop } from '../workshop';
import app from './objectstack.config';

export const MINUTE = 60_000;
const iso = (moment: number) => new Date(moment).toISOString();
const momentOf = (value: unknown) => (value == null ? null : Date.parse(String(value)));

/** Standstills as the examples speak of them: machines by code, and moments in milliseconds. */
export const standing = (room: Workshop) => ({
  iso,
  standsStill: (machine: MachineCode, params: Record<string, unknown> = {}, by: Role | User = 'technician') =>
    room.press('erp_equipment', 'erp_maintenance_stands_still', room.idOf(machine), by, { cause: 'other', ...params }),
  runsAgain: (machine: MachineCode, params: Record<string, unknown> = {}, by: Role | User = 'technician') =>
    room.press('erp_equipment', 'erp_maintenance_runs_again', room.idOf(machine), by, params),
  /** With `since`, the machine stands still since then. */
  report: (machine: MachineCode, standsStill?: { since: number }, by: Role | User = 'employee') =>
    room.press('erp_equipment', 'erp_report_maintenance_fault', room.idOf(machine), by, { what: 'It stopped', ...(standsStill ? { stands_still: true, since: iso(standsStill.since) } : {}) }),
  finish: (job: string, params: Record<string, unknown> = {}, by: Role | User = 'technician') =>
    room.press('erp_maintenance_job', 'erp_finish_maintenance', job, by, { work_done: 'Repaired', ...params }),
  /** What a manager enters in the form. */
  enter: (machine: MachineCode, from: number, to: number | null, others: Record<string, unknown> = {}, by: Role | User = 'maintenanceManager') =>
    room.call(by, 'POST', '/data/erp_equipment_standstill', {
      equipment: room.idOf(machine), cause: 'other', started_at: iso(from), ...(to === null ? {} : { ended_at: iso(to) }), ...others,
    }),
  correct: (id: string, { started_at, ended_at, ...others }: { started_at?: number; ended_at?: number | null; cause?: string }, by: Role | User = 'maintenanceManager') =>
    room.call(by, 'PATCH', `/data/erp_equipment_standstill/${id}`, {
      ...others,
      ...(started_at === undefined ? {} : { started_at: iso(started_at) }),
      ...(ended_at === undefined ? {} : { ended_at: ended_at === null ? null : iso(ended_at) }),
    }),
  activate: (machine: MachineCode, active: boolean) => room.call('maintenanceManager', 'PATCH', `/data/erp_equipment/${room.idOf(machine)}`, { active }),
  /** Every standstill, by machine and then in the order of time. */
  standstills: async () =>
    (await room.rows('erp_equipment_standstill'))
      .map(({ id, equipment, started_at, ended_at, hours, cause, maintenance_job, note }) => ({
        id: id as string, equipment: room.codeOf(equipment)!, from: momentOf(started_at)!, to: momentOf(ended_at), hours: hours == null ? null : Number(hours),
        cause: cause as string, job: (maintenance_job ?? null) as string | null, note: (note ?? null) as string | null,
      }))
      .sort((a, b) => (a.equipment < b.equipment ? -1 : a.equipment > b.equipment ? 1 : a.from - b.from)),
  standingSince: async (machine: MachineCode) => momentOf((await room.rows('erp_equipment', { id: room.idOf(machine) }))[0].standing_still_since),
  /** The report *Standstills by Month*, as an employee reads it. */
  async byMonth() {
    const { ok, data, message } = await room.call('employee', 'POST', '/analytics/dataset/query', {
      datasetName: 'erp_equipment_standstill', selection: { dimensions: ['month', 'equipment_code'], measures: ['hours', 'breakdowns', 'standstills'] },
    });
    expect(ok, message).toBe(true);
    return (data.rows as Record<string, unknown>[])
      // The platform fills the months between two that have something.
      .filter(({ standstills }) => Number(standstills) > 0)
      .map((row) => ({
        month: String(row.month).slice(0, 7), equipment: String(row.equipment_code), hours: Math.round(Number(row.hours ?? 0) * 100) / 100, breakdowns: Number(row.breakdowns),
        standstills: Number(row.standstills),
      }))
      .sort((a, b) => (`${a.month} ${a.equipment}` < `${b.month} ${b.equipment}` ? -1 : 1));
  },
});

/** The workshop in this process, on an empty database, with the stand-ins of objectstack.config.ts. `check` is what happens every hour. */
export const openStandstills = async (timeZone?: string) => {
  process.env.OS_AUTOMATION_SCHEDULED_WORK_ENABLED = 'true'; // without it no job runs; the deployment files set it
  const { data: _demoCompany, ...config } = app;
  const room = await openWorkshop(config as typeof app);
  if (timeZone) {
    const answer = await room.stack.raw('/api/settings/localization', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${await room.stack.signIn()}` },
      body: JSON.stringify({ timezone: timeZone }),
    });
    expect(answer.status, await answer.text()).toBe(200);
  }
  return {
    ...room,
    ...standing(room as unknown as Workshop),
    async check() {
      await room.stack.kernel.getService<any>('job').trigger('erp_check_maintenance');
      const runs = await room.rows('sys_job_run', { job_name: 'erp_check_maintenance' });
      expect(runs.filter(({ status }) => status !== 'success')).toEqual([]);
    },
  };
};
export type Standing = Awaited<ReturnType<typeof openStandstills>>;
