import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Answer, User } from '../kit/app';
import { runWorkshop } from '../making/workshop';
import { inspectionRoom } from '../quality/inspection-room';

const jitter = (milliseconds = 40) => new Promise((done) => setTimeout(done, Math.random() * milliseconds));
/** Release looks at much before it takes the plans. A plan that is made inactive a little later loses now and then. */
const LATER = 300;
const says = (answers: Answer[]) => answers.map(({ ok, code, message }) => (ok ? 'ok' : `${code} ${message}`)).join('\n');

/** Rules 201 and 208 of docs/stages/06-quality/design.md with several people at once: nothing that is at work names a plan that is inactive. */
describe('the inspection plan of an operation on PostgreSQL', () => {
  let room: Awaited<ReturnType<typeof runWorkshop>>;
  let plans: Awaited<ReturnType<typeof inspectionRoom>>;
  let planners: User[];
  let managers: User[];
  beforeAll(async () => {
    room = await runWorkshop();
    plans = await inspectionRoom(room, async (role) => (await room.rows('sys_user', { email: room.users[role].email }))[0].id);
    [planners, managers] = await Promise.all([room.app.users(4, 'erp_production'), room.app.users(2, 'erp_quality_manager')]);
  });
  afterAll(() => room?.close());

  let count = 0;
  const newPlan = async (): Promise<string> => (await plans.plan({ name: `Race ${++count}`, checks: [] })).id;
  const inactive = (plan: string, by = managers[0]) => by.call('PATCH', `/data/erp_inspection_plan/${plan}`, { active: false });
  const isActive = async (plan: string) => Boolean((await room.rows('erp_inspection_plan', { id: plan }))[0].active);
  /** A draft order with one reported operation for each of these plans. */
  const draftWith = async (...named: string[]) => {
    const { id } = await room.draftWorkOrder({ product: 'DESK', quantity: 10, bill: null });
    for (const [i, plan] of named.entries()) await room.create('production', 'erp_work_order_operation', { work_order: id, operation_number: (i + 1) * 10, name: `Step ${i + 1}`, reported: true, plan });
    return id as string;
  };
  const release = (id: string, by: User) => room.press('erp_work_order', 'erp_release_work_order', id, by);
  const statusOf = async (id: string) => (await room.rows('erp_work_order', { id }))[0].status;

  it('it is made inactive while operations of draft bills get it: none has an inactive plan', async () => {
    for (let round = 0; round < 20; round++) {
      const plan = await newPlan();
      const operations: string[] = [];
      for (let i = 0; i < 3; i++) operations.push((await room.draftBill({ item: 'DESK', makes: 1, lines: [{ item: 'LEG', quantity: 4 }], operations: [{ operation_number: 10, name: 'Assemble' }] })).operations[10]);
      const [off, ...given] = await Promise.all([
        jitter().then(() => inactive(plan)), ...operations.map((id, i) => jitter().then(() => planners[i].call('PATCH', `/data/erp_bill_of_materials_operation/${id}`, { plan }))),
      ]);
      const having = await room.rows('erp_bill_of_materials_operation', { plan });
      expect(await isActive(plan), says([off])).toBe(!off.ok);
      expect(having, says(given)).toHaveLength(given.filter(({ ok }) => ok).length);
      if (off.ok) expect(having, says(given)).toEqual([]);
      for (const { ok, message } of given) if (!ok) expect(message).toMatch(/^The inspection plan Race \d+ is inactive\./);
    }
  }, 180_000);

  it('it is made inactive beside Release of an order that names it: only one of the two happens', async () => {
    for (let round = 0; round < 20; round++) {
      const plan = await newPlan();
      const id = await draftWith(plan);
      const answers = await Promise.all([jitter(LATER).then(() => inactive(plan)), jitter().then(() => release(id, planners[0]))]);
      expect(answers.filter(({ ok }) => ok), says(answers)).toHaveLength(1);
      expect(answers.find(({ ok }) => !ok)).toMatchObject({ code: answers[0].ok ? 'WORK_ORDER_NOT_READY' : 'INSPECTION_PLAN_OF_OPERATIONS' });
      expect([await isActive(plan), await statusOf(id)]).toEqual(answers[0].ok ? [false, 'draft'] : [true, 'released']);
    }
  }, 180_000);

  it('two orders name two plans the other way round and are released while both plans are made inactive, without a deadlock', async () => {
    for (let round = 0; round < 20; round++) {
      const [a, b] = [await newPlan(), await newPlan()];
      const orders = [await draftWith(a, b), await draftWith(b, a)];
      const answers = await Promise.all([
        ...orders.map((id, i) => jitter().then(() => release(id, planners[i]))), ...[a, b].map((plan, i) => jitter(LATER).then(() => inactive(plan, managers[i]))),
      ]);
      for (const { ok, code } of answers) if (!ok) expect(['WORK_ORDER_NOT_READY', 'INSPECTION_PLAN_OF_OPERATIONS'], says(answers)).toContain(code);
      const statuses = await Promise.all(orders.map((id) => statusOf(id)));
      if (statuses.includes('released')) expect([await isActive(a), await isActive(b)], says(answers)).toEqual([true, true]);
    }
  }, 180_000);
});
