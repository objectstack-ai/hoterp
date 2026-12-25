import { expect } from 'vitest';
import type { Role } from '../../fixtures/stock-company';
import type { User } from '../../kit/app';
import { allowed, dayOf, JOB, openJobs } from '../jobs/bench';
import type { MachineCode, PlanOf, Workshop } from '../workshop';

export const READING = 'erp_meter_reading';
export const PLAN = 'erp_maintenance_plan';
export const MACHINE = 'erp_equipment';
/** What the meters of the examples count: SAW hours, VAN kilometres, LIFT has none. */
export const UNITS = { SAW: 'HUR', VAN: 'KMT', LIFT: null } as const;
type By = Role | User;
/** What a hook refuses comes from saving a record with this sentence, and without the code. */
export const notSaved = (message: string) => expect.objectContaining({ ok: false, status: 409, message: expect.stringContaining(message) });
/** A plan as the examples of meters write it: by time, by run or both. */
export interface MeterPlanOf {
  machine: MachineCode | string;
  every?: PlanOf['every'];
  first_due_on?: string;
  days_before?: number;
  counted_from?: string;
  name?: string;
  active?: boolean;
  technician?: string;
  steps?: string[];
  parts?: [item: string, quantity: number][];
  certificate_required?: boolean;
  /** Or every (a run), first due at, and made so much run before. */
  run?: number;
  at?: number;
  before?: number;
}

/** What the examples say about meters. A technician reads them, unless somebody else is named. */
export const readingMeters = (room: Workshop) => {
  const one = async (object: string, id: string) => (await room.rows(object, { id }))[0];
  const values = ({ every, run, at, before, ...others }: Omit<MeterPlanOf, 'machine'>) => ({
    ...(every ? { every: every[0], every_unit: every[1] } : {}),
    ...(run === undefined ? {} : { every_run: run }), ...(at === undefined ? {} : { first_due_run: at }), ...(before === undefined ? {} : { run_before: before }), ...others,
  });
  return {
    read: (machine: MachineCode | string, value: unknown, read_on?: string, by: By = 'technician') =>
      room.press(MACHINE, 'erp_enter_maintenance_reading', room.idOf(machine), by, { value, ...(read_on ? { read_on } : {}) }),
    replace: (machine: MachineCode, last_value: number, first_value = 0, by: By = 'maintenanceManager') =>
      room.press(MACHINE, 'erp_replace_maintenance_meter', room.idOf(machine), by, { last_value, first_value }),
    correct: (job: string, value: unknown, by: By = 'maintenanceManager') => room.press(JOB, 'erp_correct_maintenance_reading', job, by, { value }),
    copy: (plan: string, machines: string[], first_due_on?: string, by: By = 'maintenanceManager') =>
      room.press(PLAN, 'erp_copy_maintenance_plan', plan, by, { machines: machines.map(room.idOf), ...(first_due_on ? { first_due_on } : {}) }),
    remove: (reading: string, by: By = 'maintenanceManager') => room.call(by, 'DELETE', `/data/${READING}/${reading}`),
    /** The readings of a machine in order. */
    readings: async (machine: MachineCode | string) =>
      (await room.rows(READING, { equipment: room.idOf(machine) }))
        .map(({ id, read_on, value, run, carried_over, new_meter, maintenance_job, entry }) => ({
          id: id as string, read_on: dayOf(read_on)!, value: Number(value), run: Number(run), carried_over: Number(carried_over), new_meter: Boolean(new_meter), maintenance_job, entry: Number(entry),
        }))
        .sort((a, b) => (a.read_on === b.read_on ? a.entry - b.entry : a.read_on < b.read_on ? -1 : 1)),
    /** What the machine shows: value, run and day of its newest reading. */
    async shows(machine: MachineCode | string) {
      const { meter_value, meter_run, meter_read_on } = await one(MACHINE, room.idOf(machine));
      return { value: meter_value == null ? null : Number(meter_value), run: meter_run == null ? null : Number(meter_run), on: dayOf(meter_read_on) };
    },
    /** Saves a plan and answers what the app says to it. */
    save: ({ machine, ...plan }: MeterPlanOf, by: By = 'maintenanceManager') =>
      room.call(by, 'POST', `/data/${PLAN}`, { equipment: room.idOf(machine), name: `Service of ${machine}`, ...values(plan) }),
    changePlan: (plan: string, others: Omit<MeterPlanOf, 'machine'>, by: By = 'maintenanceManager') => room.call(by, 'PATCH', `/data/${PLAN}/${plan}`, values(others)),
    /** What a plan is next due on and at. */
    async next(plan: string) {
      const { next_due_on, next_due_run } = await one(PLAN, plan);
      return { on: dayOf(next_due_on), at: next_due_run == null ? null : Number(next_due_run) };
    },
    /** What a job is due on and at, and for when it is planned. */
    async due(job: string) {
      const { due_on, due_run, planned_for, overdue } = await one(JOB, job);
      return { on: dayOf(due_on), at: due_run == null ? null : Number(due_run), planned: dayOf(planned_for), overdue: Boolean(overdue) };
    },
  };
};

/** The workshop in this process, in which the saw and the van have a meter. */
export const openMeters = async (...app: Parameters<typeof openJobs>) => {
  const room = await openJobs(...app);
  const meters = readingMeters(room as unknown as Workshop);
  const engine = room.stack.kernel.getService<any>('objectql');
  const system = { context: { isSystem: true } };
  const fit = async () => {
    for (const [code, meter_unit] of Object.entries(UNITS)) await engine.update(MACHINE, { id: room.idOf(code), meter_unit, last_reading: 0 }, system);
  };
  await fit();
  return {
    ...room,
    ...meters,
    engine,
    /** Saves a plan that has to be right, with its steps and parts, and answers its id. */
    async plans({ steps = [], parts = [], ...plan }: MeterPlanOf) {
      const { id } = allowed(await meters.save(plan)).record;
      for (const what of steps) await room.create('maintenanceManager', `${PLAN}_step`, { maintenance_plan: id, what });
      for (const [item, quantity] of parts) await room.create('maintenanceManager', `${PLAN}_part`, { maintenance_plan: id, item: room.idOf(item), quantity });
      return id as string;
    },
    async empty() {
      await engine.delete(READING, { where: { id: { $ne: null } }, multi: true, ...system });
      await room.empty();
      await fit();
    },
  };
};
export type Meters = Awaited<ReturnType<typeof openMeters>>;
