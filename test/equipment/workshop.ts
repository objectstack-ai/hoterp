import assert from 'node:assert/strict';
import { MACHINES, PARTS, PEOPLE, type Person } from '../fixtures/equipment';
import { day, type Role } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { openStockroom, runStockroom, type Stockroom } from '../movements/stockroom';

export type MachineCode = keyof typeof MACHINES;
/** A plan as the examples write it: every month, counted from when it was done, no days before, unless the example says otherwise. */
export interface PlanOf {
  machine: MachineCode;
  every?: [number, 'days' | 'weeks' | 'months' | 'years'];
  first_due_on?: string;
  steps?: string[];
  parts?: [item: string, quantity: number][];
  [field: string]: unknown;
}
export interface JobOf {
  machine: MachineCode;
  steps?: string[];
  parts?: [item: string, quantity: number][];
  [field: string]: unknown;
}

/** What a test of stage 6E-1 needs on top of the stockroom: the machines of the examples, plans and jobs by code, and their buttons. */
export const workshop = async (room: Stockroom, userIdOf: (role: Role) => Promise<string>) => {
  const people = Object.fromEntries(await Promise.all(Object.entries(PEOPLE).map(async ([name, role]) => [name, await userIdOf(role)]))) as Record<Person, string>;
  for (const [code, values] of Object.entries(PARTS)) room.know(code, (await room.create('masterData', 'erp_item', { code, ...values })).id);
  for (const [code, values] of Object.entries(MACHINES)) room.know(code, (await room.create('maintenanceManager', 'erp_equipment', { code, ...values, responsible: people.Dana })).id);
  const kept = await room.call('masterData', 'PATCH', `/data/erp_warehouse/${room.idOf('MAIN')}`, { keeper: people.Marcus });
  assert.ok(kept.ok, kept.message);

  const lines = async (by: Role | User, object: 'erp_maintenance_plan' | 'erp_maintenance_job', id: string, steps: string[], parts: [string, number][]) => {
    for (const what of steps) await room.create(by, `${object}_step`, { [object.slice(4)]: id, what });
    for (const [item, quantity] of parts) await room.create(by, `${object}_part`, { [object.slice(4)]: id, item: room.idOf(item), quantity });
  };
  return {
    people,
    /**
     * Saves a plan with its steps and parts. Answers it as it was saved. A plan that has any is active only when they are there: where the maintenance check runs beside a
     * test, it would make the job of a plan that is due without them.
     */
    async plan({ machine, every: [every, every_unit] = [1, 'months'], steps = [], parts = [], ...others }: PlanOf, by: Role | User = 'maintenanceManager') {
      const waits = others.active !== false && steps.length + parts.length > 0;
      const plan = await room.create(by, 'erp_maintenance_plan', { equipment: room.idOf(machine), name: `Service of ${machine}`, every, every_unit, first_due_on: day(), ...others, ...(waits && { active: false }) });
      await lines(by, 'erp_maintenance_plan', plan.id, steps, parts);
      if (waits) {
        const active = await room.call(by, 'PATCH', `/data/erp_maintenance_plan/${plan.id}`, { active: true });
        assert.ok(active.ok, active.message);
        plan.active = true;
      }
      return plan as { id: string; [field: string]: any };
    },
    /** Saves a job by hand: a repair, unless the example says otherwise. */
    async job({ machine, steps = [], parts = [], ...others }: JobOf, by: Role | User = 'technician') {
      const job = await room.create(by, 'erp_maintenance_job', { equipment: room.idOf(machine), subject: 'It squeaks', ...others });
      await lines(by, 'erp_maintenance_job', job.id, steps, parts);
      return job as { id: string; job_number: string; [field: string]: any };
    },
    /** Presses a button of a record. */
    press: (object: string, action: string, id: string, by: Role | User, params: Record<string, unknown> = {}) =>
      room.call(by, 'POST', `/actions/${object}/${action}/${id}`, { params }),
    stepsOf: async (object: 'erp_maintenance_plan' | 'erp_maintenance_job', id: string) =>
      (await room.rows(`${object}_step`, { [object.slice(4)]: id })).sort((a, b) => a.position - b.position),
    partsOf: async (object: 'erp_maintenance_plan' | 'erp_maintenance_job', id: string) =>
      (await room.rows(`${object}_part`, { [object.slice(4)]: id })).sort((a, b) => a.position - b.position),
  };
};
export type Workshop = Stockroom & Awaited<ReturnType<typeof workshop>>;

// Each before what it names. In between go the movements, which name machines and jobs, with what the stockroom empties, and then the jobs.
const EMPTIED_FIRST = ['erp_maintenance_notice', 'erp_equipment_standstill', 'erp_maintenance_job_step', 'erp_maintenance_job_part'];
const EMPTIED_LAST = ['erp_maintenance_plan_step', 'erp_maintenance_plan_part', 'erp_maintenance_plan'];

/** In this process, on an empty database. */
export const openWorkshop = async (...app: Parameters<typeof openStockroom>) => {
  const room = await openStockroom(...app);
  const engine = room.stack.kernel.getService<any>('objectql');
  const system = { context: { isSystem: true } };
  const remove = async (objects: string[]) => {
    for (const object of objects) await engine.delete(object, { where: { id: { $ne: null } }, multi: true, ...system });
  };
  const more = await workshop(room, async (role) => (await room.rows('sys_user', { email: `${role.toLowerCase()}@example.com` }))[0].id);
  return {
    ...room,
    ...more,
    /** Writes as an action does, which nobody can do in the app before that action is built: the status of a job, or the plan it comes from. */
    asSystem: (object: string, values: Record<string, unknown>) =>
      (values.id ? engine.update(object, values, system) : engine.insert(object, values, system)) as Promise<Record<string, any>>,
    async empty() {
      await remove(EMPTIED_FIRST);
      await room.empty();
      // A repair names the job that found it, and has the higher number.
      const jobs = (await room.rows('erp_maintenance_job')).sort((a, b) => (a.job_number < b.job_number ? 1 : -1));
      for (const { id } of jobs) await engine.delete('erp_maintenance_job', { where: { id }, ...system });
      await remove(EMPTIED_LAST);
      for (const code of Object.keys(MACHINES)) await engine.update('erp_equipment', { id: room.idOf(code), active: true, standing_still_since: null }, system);
    },
  };
};
/** In the built app on PostgreSQL, for what several people do at once. */
export const runWorkshop = async (...app: Parameters<typeof runStockroom>) => {
  const room = await runStockroom(...app);
  return { ...room, ...(await workshop(room, async (role) => (await room.rows('sys_user', { email: room.users[role].email }))[0].id)) };
};
