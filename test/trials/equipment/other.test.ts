import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { day } from '../../fixtures/stock-company';
import { runWorkshop } from '../../equipment/workshop';
import type { User } from '../../kit/app';
import { allAtOnce, outcomes } from '../../kit/concurrency';

// The questions under *To try in the skeleton PR* of docs/stages/06-equipment/design.md that need no screen. What came out is in docs/stages/06-equipment/trials.md.
describe('maintenance on the running app', () => {
  let room: Awaited<ReturnType<typeof runWorkshop>>;
  beforeAll(async () => {
    room = await runWorkshop('test/trials/equipment/objectstack.config.ts');
  });
  afterAll(() => room?.close());

  const FINISH = 'erp_finish_maintenance';
  const settled = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));
  const upload = async (by: User, name: string, mimeType: string) => {
    const { token } = by as unknown as { token: string };
    const { origin } = room.app;
    const headers = { origin, authorization: `Bearer ${token}` };
    const { data } = await by.call('POST', '/storage/upload/presigned', { filename: name, mimeType, size: 4 });
    const put = await fetch(new URL(data.uploadUrl, origin), { method: data.method, headers: { ...headers, ...data.headers }, body: 'file' });
    expect(put.ok, await put.text()).toBe(true);
    expect(await by.call('POST', '/storage/upload/complete', { fileId: data.fileId })).toMatchObject({ ok: true });
    return data.fileId as string;
  };
  const jobOf = async (plan: string) => {
    const made = await room.press('erp_maintenance_plan', 'erp_make_maintenance_job_now', plan, 'technician');
    expect(made.ok, `${made.code} ${made.message}`).toBe(true);
    return made.data.id as string;
  };

  it('a plan with its steps and parts is saved in one go, or not at all', async () => {
    const save = (quantity: number) =>
      room.call('maintenanceManager', 'POST', '/batch', {
        operations: [
          { object: 'erp_maintenance_plan', action: 'create', data: { equipment: room.idOf('SAW'), name: 'In one go', every: 1, every_unit: 'months', first_due_on: day(60) } },
          ...['Change the oil', 'Check the belt'].map((what) => ({ object: 'erp_maintenance_plan_step', action: 'create', data: { maintenance_plan: { $ref: 0 }, what } })),
          { object: 'erp_maintenance_plan_part', action: 'create', data: { maintenance_plan: { $ref: 0 }, item: room.idOf('OIL'), quantity, unit: quantity < 0 ? 'gallon' : undefined } },
        ],
      });
    const refused = await save(-1);
    console.log(`with a wrong unit: ${refused.status} ${refused.code} ${refused.message}`);
    expect(refused.ok).toBe(false);
    expect(await room.rows('erp_maintenance_plan', { name: 'In one go' })).toEqual([]);

    const saved = await save(2);
    console.log(`saved in one go: ${saved.ok ? 'ok' : `${saved.status} ${saved.code} ${saved.message}`}`);
    const [plan] = await room.rows('erp_maintenance_plan', { name: 'In one go' });
    expect((await room.stepsOf('erp_maintenance_plan', plan.id)).map(({ position, what }) => [Number(position), what])).toEqual([[0, 'Change the oil'], [1, 'Check the belt']]);
    expect(await room.partsOf('erp_maintenance_plan', plan.id)).toHaveLength(1);
    // The maintenance check runs every three seconds here: a plan that is due is never made a job of before its steps are there.
    const due = await Promise.all(Array.from({ length: 20 }, (_, i) =>
      room.call('maintenanceManager', 'POST', '/batch', {
        operations: [
          { object: 'erp_maintenance_plan', action: 'create', data: { equipment: room.idOf('VAN'), name: `Due ${i}`, every: 1, every_unit: 'months', first_due_on: day() } },
          ...Array.from({ length: 8 }, (_, n) => ({ object: 'erp_maintenance_plan_step', action: 'create', data: { maintenance_plan: { $ref: 0 }, what: `Step ${n}` } })),
        ],
      })));
    expect(due.every(({ ok }) => ok)).toBe(true);
    await vi.waitFor(async () => expect((await room.rows('erp_maintenance_job')).filter(({ subject }) => /^Due/.test(subject))).toHaveLength(20), { timeout: 30_000 });
    const steps = await room.app.database.query<{ steps: string }>(
      `select distinct count(*) as steps from erp_maintenance_job_step s join erp_maintenance_job j on j.id = s.maintenance_job where j.subject like 'Due %' group by j.id`);
    expect(steps).toEqual([{ steps: '8' }]);
  });

  it('the certificate is checked in the body', async () => {
    const plan = await room.plan({ machine: 'LIFT', certificate_required: true, first_due_on: day(30), steps: ['Test the brakes'] });
    const job = await jobOf(plan.id);
    const none = await room.press('erp_maintenance_job', FINISH, job, 'technician');
    console.log(`without: ${none.status} ${none.code}\n${none.message}`);
    expect(none.code).toBe('JOB_INCOMPLETE');
    const [step] = await room.stepsOf('erp_maintenance_job', job);
    expect(await room.call('technician', 'PATCH', `/data/erp_maintenance_job_step/${step.id}`, { result: 'ok' })).toMatchObject({ ok: true });
    const wrong = await room.call('technician', 'PATCH', `/data/erp_maintenance_job/${job}`, { certificate: 'no-such-file' });
    console.log(`a certificate that is no file, saved on the job: ${wrong.ok ? 'saved' : `${wrong.status} ${wrong.code} ${wrong.message}`}`);
    expect(await room.press('erp_maintenance_job', FINISH, job, 'technician')).toMatchObject({ code: 'JOB_INCOMPLETE', message: expect.stringContaining('certificate') });
    const file = await upload(room.users.technician, 'certificate.pdf', 'application/pdf');
    expect(await room.call('technician', 'PATCH', `/data/erp_maintenance_job/${job}`, { certificate: file })).toMatchObject({ ok: true });
    const finished = await room.press('erp_maintenance_job', FINISH, job, 'technician');
    console.log('with one:', JSON.stringify(finished.data ?? finished));
    expect(finished.data.certificate).toEqual({ name: 'certificate.pdf', owner: true });
    // Everybody sees it, as they see the job.
    const { data } = await room.call('employee', 'GET', `/data/erp_maintenance_job/${job}`);
    console.log('what an employee reads of it:', JSON.stringify((data.record ?? data).certificate));
  });

  it('a plan takes its own row first when it is saved', async () => {
    const managers = await room.app.users(10, 'erp_maintenance_manager');
    const technicians = await room.app.users(1, 'erp_technician');
    for (let round = 1; round <= 5; round++) {
      const plan = await room.plan({ machine: 'SAW', name: `Round ${round}`, first_due_on: day(40) });
      const job = await jobOf(plan.id);
      // Ten people save the plan while somebody finishes its job. Whoever comes last works it out from the finished job.
      const [finished, ...saved] = await Promise.all([
        room.press('erp_maintenance_job', FINISH, job, technicians[0]),
        ...managers.map((by, i) => room.call(by, 'PATCH', `/data/erp_maintenance_plan/${plan.id}`, { every: i + 1 })),
      ]);
      expect(finished.ok, `${finished.code} ${finished.message}`).toBe(true);
      for (const answer of saved) expect(answer.ok, `${answer.code} ${answer.message}`).toBe(true);
      const [now] = await room.rows('erp_maintenance_plan', { id: plan.id });
      const next = new Date(`${day()}T00:00:00Z`);
      next.setUTCMonth(next.getUTCMonth() + Number(now.every));
      const text = (value: unknown) => (value instanceof Date ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}` : String(value).slice(0, 10));
      console.log(`round ${round}: every ${now.every}, last done ${text(now.last_done_on)}, next due ${text(now.next_due_on)}`);
      expect([text(now.last_done_on), text(now.next_due_on)]).toEqual([day(), next.toISOString().slice(0, 10)]);
    }
  });

  it('20 people make the job of a plan now, and 20 report one machine', async () => {
    const technicians = await room.app.users(20, 'erp_technician');
    const employees = await room.app.users(20);
    for (let round = 1; round <= 3; round++) {
      const plan = await room.plan({ machine: 'SAW', name: `At once ${round}`, first_due_on: day(40) });
      const made = outcomes(await allAtOnce(technicians, (by) => room.press('erp_maintenance_plan', 'erp_make_maintenance_job_now', plan.id, by)));
      await room.app.database.query(`update erp_equipment set standing_still_since = null where id = '${room.idOf('LIFT')}'; update erp_equipment_standstill set ended_at = now() where ended_at is null`);
      const before = (await room.rows('erp_equipment_standstill')).length;
      const reported = outcomes(await allAtOnce(employees, (by) => room.press('erp_equipment', 'erp_report_maintenance_fault', room.idOf('LIFT'), by, { what: 'It drops', stands_still: true })));
      const standstills = (await room.rows('erp_equipment_standstill')).length - before;
      console.log(`round ${round}:`, JSON.stringify({ made, reported, standstills }));
      expect({ made, reported, standstills }).toEqual({ made: { ok: 1, PLAN_HAS_JOB: 19 }, reported: { ok: 20 }, standstills: 1 });
    }
  });

  it('a notice of a transaction that is rolled back is not sent', async () => {
    const { data: session } = await room.users.maintenanceManager.call('GET', '/auth/get-session');
    const inbox = async () => (await room.rows('sys_inbox_message', { user_id: session.user.id })).filter(({ title }) => title === 'This must not arrive').length;
    const plan = await room.plan({ machine: 'LIFT', name: 'Rolled back', first_due_on: day(40) });
    const job = await jobOf(plan.id);
    for (let i = 0; i < 5; i++) expect((await room.press('erp_maintenance_job', 'erp_reopen_maintenance', job, 'maintenanceManager')).code).toBe('JOB_NOT_CLOSED');
    await settled(4_000);
    expect(await inbox()).toBe(0);
    expect((await room.rows('erp_maintenance_notice')).filter(({ title }) => title === 'This must not arrive')).toEqual([]);
    // The same, when it is not refused: it is told once.
    expect(await room.press('erp_maintenance_job', FINISH, job, 'technician')).toMatchObject({ ok: true });
    expect(await room.press('erp_maintenance_job', 'erp_reopen_maintenance', job, 'maintenanceManager')).toMatchObject({ ok: true });
    await vi.waitFor(async () => expect(await inbox()).toBe(1), { timeout: 10_000 });
  });

  it('a draft line, or the draft, is deleted while its part belongs to a done job', async () => {
    for (const what of ['line', 'draft'] as const) {
      const job = await room.job({ machine: 'LIFT', parts: [['OIL', 1]] });
      const draft = await room.draft({ type: 'issue', reason: 'own_use', from: 'MAIN', lines: [{ item: 'OIL', quantity: 1 }], maintenance_job: job.id, equipment: room.idOf('LIFT') });
      await room.app.database.query(`update erp_maintenance_job_part set movement_line = '${draft.lines[0]}' where maintenance_job = '${job.id}'`);
      expect(await room.press('erp_maintenance_job', FINISH, job.id, 'technician', { work_done: 'Oiled' })).toMatchObject({ ok: true });
      const [part] = await room.partsOf('erp_maintenance_job', job.id);
      const byHand = await room.call('technician', 'PATCH', `/data/erp_maintenance_job_part/${part.id}`, { quantity: 5 });
      expect(byHand.ok).toBe(false);
      const deleted = await room.call('clerk', 'DELETE', what === 'line' ? `/data/erp_stock_movement_line/${draft.lines[0]}` : `/data/erp_stock_movement/${draft.id}`);
      const [after] = await room.partsOf('erp_maintenance_job', job.id);
      console.log(`the ${what}: ${deleted.ok ? 'deleted' : `${deleted.status} ${deleted.code} ${deleted.message}`}; the part names ${after.movement_line}; by hand: ${byHand.status} ${byHand.code}`);
      expect([deleted.ok, after.movement_line, Number(after.quantity)]).toEqual([true, null, 1]);
    }
  });

  it('parts used come as two numbers, issued and brought back', async () => {
    await room.receive('MAIN', [{ item: 'FILTER', quantity: 100 }, { item: 'BELT', quantity: 2_000 }]);
    const job = await room.job({ machine: 'VAN' });
    const about = { maintenance_job: job.id, equipment: room.idOf('VAN') };
    await room.issue('MAIN', [{ item: 'FILTER', quantity: 10 }], { reason: 'own_use', ...about });
    await room.receive('MAIN', [{ item: 'FILTER', quantity: 3 }], { reason: 'brought_back', ...about });
    const reversed = await room.issue('MAIN', [{ item: 'FILTER', quantity: 50 }], { reason: 'own_use', ...about });
    expect(await room.call('manager', 'POST', `/actions/erp_stock_movement/erp_reverse_movement/${reversed.id}`, { params: {} })).toMatchObject({ ok: true });
    await room.draft({ type: 'issue', reason: 'own_use', from: 'MAIN', lines: [{ item: 'FILTER', quantity: 7 }], ...about });
    const query = async (by: 'technician' | 'employee', datasetName: string, measure: string) => {
      const answer = await room.call(by, 'POST', '/analytics/dataset/query', { datasetName, selection: { dimensions: ['equipment', 'item', 'unit'], measures: [measure] } });
      return { ...answer, numbers: (answer.data?.rows as Record<string, unknown>[] | undefined)?.map((row) => Number(row[measure])).sort() };
    };
    const [taken, back] = [() => query('technician', 'erp_parts_taken', 'taken'), () => query('technician', 'erp_parts_brought_back', 'brought_back')];
    // The issue that was reversed, its reversal and the draft are not in it.
    expect([(await taken()).numbers, (await back()).numbers]).toEqual([[10], [3]]);
    // Many more, written past the app: the platform reads at most 1,000 movements where it cannot look them up in the same query.
    const { id, lines } = await room.issue('MAIN', [{ item: 'BELT', quantity: 1 }], { reason: 'own_use', ...about });
    const again = (table: string, of: string, changed: string) => room.app.database.query(
      `insert into ${table} select (jsonb_populate_record(t, jsonb_build_object(${changed}))).* from ${table} t, generate_series(1, 1100) n where t.id = '${of}'`);
    await again('erp_stock_movement', id, `'id', 'many' || n, 'movement_number', 'MANY' || n`);
    await again('erp_stock_movement_line', lines[0], `'id', 'manyl' || n, 'stock_movement', 'many' || n`);
    const many = [(await taken()).numbers, (await back()).numbers];
    console.log('after more than 1,000 movements:', JSON.stringify(many));
    expect(many).toEqual([[10, 1101], [3]]);
    expect(await query('employee', 'erp_parts_taken', 'taken')).toMatchObject({ ok: false, status: 403 });
  });

  it('standstills by month where the organization is (EX-06-37)', async () => {
    const { token } = room.app.owner as unknown as { token: string };
    const inZone = async (timezone: string) => {
      const set = await fetch(`${room.app.origin}/api/settings/localization`, {
        method: 'PUT', headers: { 'content-type': 'application/json', origin: room.app.origin, authorization: `Bearer ${token}` }, body: JSON.stringify({ timezone }),
      });
      expect(set.status, await set.text()).toBe(200);
      const { data } = await room.call('employee', 'POST', '/analytics/dataset/query', {
        datasetName: 'erp_equipment_standstill', selection: { dimensions: ['month', 'equipment_code'], measures: ['hours', 'breakdowns', 'standstills'] },
      });
      return (data.rows as Record<string, unknown>[]).filter(({ month }) => /2026|Jun|Jul/.test(String(month))).map((row) => ({ ...row, hours: Number(row.hours) }));
    };
    await room.app.database.query(`delete from erp_equipment_standstill`);
    // The times of the example in New York, which is four hours behind UTC in summer: the last one began on July 1 at 02:00 UTC.
    for (const [from, to, cause, hours] of [['2026-06-10T12:00Z', '2026-06-10T13:30Z', 'breakdown', 1.5], ['2026-06-20T14:00Z', '2026-06-20T16:00Z', 'maintenance', 2], ['2026-07-01T02:00Z', '2026-07-01T08:00Z', 'breakdown', 6]] as const) {
      const { id } = await room.create('maintenanceManager', 'erp_equipment_standstill', { equipment: room.idOf('SAW'), started_at: from, ended_at: to, cause });
      await room.app.database.query(`update erp_equipment_standstill set hours = ${hours} where id = '${id}'`);
    }
    const [there, inUtc] = [await inZone('America/New_York'), await inZone('UTC')];
    console.log('New York:', JSON.stringify(there), '\nUTC:', JSON.stringify(inUtc));
    expect(there).toEqual([expect.objectContaining({ hours: 9.5, breakdowns: 2, standstills: 3 })]);
    expect(inUtc).toHaveLength(2);
  });
});
