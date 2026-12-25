import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day as T } from '../../fixtures/stock-company';
import { allowed, JOB } from '../jobs/bench';
import { asking } from '../parts/asking';
import { openNotices, titles, type Notices } from './bench';

const NOTICE = 'erp_maintenance_notice';

/** Rule 174, in the app: what comes to whose inbox. */
describe('Notices of maintenance', () => {
  let room: Notices;
  let Dana: string;
  let Priya: string;
  let Marcus: string;
  let ADMIN: string;
  beforeAll(async () => {
    room = await openNotices();
    ({ Dana, Priya, Marcus } = room.people);
    const [member] = (await room.rows('sys_member')).filter(({ role }) => role === 'owner');
    ADMIN = (await room.rows('sys_user', { id: member.user_id }))[0].email.replace('@example.com', '');
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());

  const opens = (id: string) => `/${JOB}/${id}`;
  const give = async (job: string, to: string | null, by: 'technician' | 'maintenanceManager' = 'maintenanceManager') => allowed(await room.change(JOB, job, { assigned_to: to }, by));
  /** Leaves a notice as a server does that stopped before it sent it, eleven minutes ago. */
  const leaveUnsent = (id: string) =>
    room.engine.update(NOTICE, { told: false, created_at: new Date(Date.now() - 660_000).toISOString() }, { where: { id }, multi: true, context: { isSystem: true, preserveAudit: true } });
  const setBanned = async (id: string, banned: boolean) => room.engine.update('sys_user', { id, banned }, { context: { isSystem: true } });

  describe('who a job is assigned to', () => {
    it('is told of a fault by its number, its machine and what is wrong', async () => {
      const { id, job_number } = allowed(await room.report('LIFT', { what: 'It rattles' }));
      expect(await room.news()).toEqual([{ to: 'Dana', title: `Forklift: ${job_number} is assigned to you`, message: `It rattles. Planned for ${T()}.`, opens: opens(id) }]);
    });

    it('is told when somebody else gives it to them, each time, and not when they take it themselves', async () => {
      const { id, job_number } = await room.job({ machine: 'LIFT', assigned_to: Priya }); // Priya saves it
      allowed(await room.start(id));
      expect(await room.news()).toEqual([]);
      const isYours = `Forklift: ${job_number} is assigned to you`;
      await give(id, Dana, 'technician');
      expect(titles(await room.news())).toEqual([`Dana: ${isYours}`]);
      await give(id, Priya);
      expect(titles(await room.news())).toEqual([`Priya: ${isYours}`]);
      await give(id, Dana);
      expect(await room.news()).toEqual([]);
      await give(id, Priya);
      expect(titles(await room.news())).toEqual([`Priya: ${isYours}`]);
    });

    it('is not told of any other change of the job, nor of one that has nobody', async () => {
      const { id } = await room.job({ machine: 'LIFT', assigned_to: Dana });
      expect(await room.news()).toHaveLength(1);
      allowed(await room.change(JOB, id, { planned_for: T(3), waiting_for: 'parts' }, 'technician'));
      await give(id, null, 'technician');
      const { id: nobodys } = await room.job({ machine: 'LIFT' });
      allowed(await room.start(nobodys)); // it becomes Priya's, who pressed Start
      expect(await room.news()).toEqual([]);
    });

    it('is told of a job that the check or somebody else makes of a plan', async () => {
      await room.ofLift({ name: 'Oil the chain', technician: Priya, first_due_on: T(2), days_before: 5 });
      const [made] = await room.check();
      const { job_number } = await room.jobOf(made);
      expect(await room.news()).toEqual([{ to: 'Priya', title: `Forklift: ${job_number} is assigned to you`, message: `Oil the chain. Planned for ${T(2)}.`, opens: opens(made) }]);
      await room.makeNow((await room.ofLift({ name: 'By herself', technician: Priya })).id);
      expect(await room.news()).toEqual([]);
      await room.makeNow((await room.ofLift({ name: 'For Dana' })).id);
      expect((await room.news()).map(({ to, message }) => [to, message])).toEqual([['Dana', `For Dana. Planned for ${T()}.`]]);
    });

    it('is told of the repair that Finish made for them, unless they pressed it', async () => {
      for (const assigned_to of [Priya, Dana]) {
        const { id } = await room.job({ machine: 'LIFT', assigned_to, steps: ['Look at the chain'] });
        await room.news();
        allowed(await room.setStep(id, 0, { result: 'not_ok', note: 'worn' }));
        allowed(await room.finish(id, { work_done: 'Looked' }));
        const news = await room.news();
        expect(news.map(({ to, message }) => [to, message])).toEqual(assigned_to === Priya ? [] : [['Dana', `Look at the chain. Planned for ${T()}.`]]);
      }
    });

    it('is not told when the job is not made after all', async () => {
      const mine = { equipment: room.idOf('LIFT'), subject: 'x', assigned_to: Dana };
      await expect(room.engine.transaction(async (context: object) => {
        await room.engine.insert(JOB, mine, { context: { ...context, isSystem: true } });
        throw new Error('and back');
      })).rejects.toThrow('and back');
      expect([await room.rows(JOB), await room.rows(NOTICE), await room.news()]).toEqual([[], [], []]);
    });
  });

  describe('when a job becomes overdue', () => {
    it('EX-06-11 Overdue', async () => {
      const today = await room.job({ machine: 'LIFT', assigned_to: Priya, due_on: T() });
      const yesterday = await room.job({ machine: 'LIFT', assigned_to: Priya, due_on: T(-1) });
      await room.check();
      await room.check();
      expect([(await room.jobOf(today.id)).overdue, (await room.jobOf(yesterday.id)).overdue]).toEqual([false, true]);
      const notice = { title: `Forklift: ${yesterday.job_number} is overdue`, message: `It squeaks. It was due on ${T(-1)}.`, opens: opens(yesterday.id) };
      expect(await room.news()).toEqual([{ to: 'Dana', ...notice }, { to: 'Priya', ...notice }]);
    });

    it('tells one person once, and only who maintains the machine if the job has nobody', async () => {
      const danas = await room.job({ machine: 'LIFT', assigned_to: Dana, due_on: T(-1) });
      const nobodys = await room.job({ machine: 'LIFT', due_on: T(-1) });
      await room.news();
      await room.check();
      expect(titles(await room.news())).toEqual([danas, nobodys].map(({ job_number }) => `Dana: Forklift: ${job_number} is overdue`));
    });

    it('tells again when it is overdue anew, and not when it is only given to somebody else', async () => {
      const { id, job_number } = await room.job({ machine: 'LIFT', assigned_to: Priya, due_on: T(-1) });
      const both = [`Dana: Forklift: ${job_number} is overdue`, `Priya: Forklift: ${job_number} is overdue`];
      await room.check();
      expect(titles(await room.news())).toEqual(both);
      await give(id, Dana);
      await give(id, Priya, 'technician');
      await room.check();
      expect(await room.news()).toEqual([]);

      allowed(await room.change(JOB, id, { due_on: T(1) }, 'technician'));
      await room.check();
      expect([await room.news(), (await room.jobOf(id)).overdue]).toEqual([[], false]);
      allowed(await room.change(JOB, id, { due_on: T(-2) }, 'technician'));
      await room.check();
      expect(titles(await room.news())).toEqual(both);

      allowed(await room.finish(id, { work_done: 'Oiled' }));
      allowed(await room.reopen(id));
      await room.check();
      expect(titles(await room.news())).toEqual(both);
    });

    it('a job that is made late is assigned and overdue at once', async () => {
      await room.ofLift({ technician: Priya, first_due_on: T(-3) });
      const [made] = await room.check();
      const { job_number } = await room.jobOf(made);
      expect(titles(await room.news())).toEqual([
        `Priya: Forklift: ${job_number} is assigned to you`, `Dana: Forklift: ${job_number} is overdue`, `Priya: Forklift: ${job_number} is overdue`,
      ]);
    });
  });

  describe('who reported a fault', () => {
    it('EX-06-26 A repair', async () => {
      const { id, job_number } = allowed(await room.report('LIFT'));
      await room.news();
      expect(await room.finish(id)).toMatchObject({ code: 'JOB_INCOMPLETE' });
      expect(await room.finish(id, { work_done: 'Tightened', done_on: T(-1) })).toMatchObject({ code: 'DONE_TOO_EARLY' });
      expect(await room.news()).toEqual([]);
      allowed(await room.finish(id, { work_done: 'Tightened', done_on: T() }));
      expect(await room.news()).toEqual([{ to: 'employee', title: `Forklift: ${job_number} is done`, message: 'It rattles. What was done: Tightened', opens: opens(id) }]);
      // The news was taken back, so it is news again.
      allowed(await room.reopen(id));
      allowed(await room.finish(id));
      expect(titles(await room.news())).toEqual([`employee: Forklift: ${job_number} is done`]);
    });

    it('is told why it is cancelled', async () => {
      const { id, job_number } = allowed(await room.report('LIFT'));
      await room.news();
      allowed(await room.cancel(id, { reason: 'Reported twice' }));
      expect(await room.news()).toEqual([{ to: 'employee', title: `Forklift: ${job_number} is cancelled`, message: 'It rattles. Why it was cancelled: Reported twice', opens: opens(id) }]);
    });

    it('is not told when they finish or cancel it themselves', async () => {
      const { id: finished } = allowed(await room.report('LIFT', {}, 'technician'));
      const { id: cancelled } = allowed(await room.report('SAW', {}, 'maintenanceManager'));
      await room.news();
      allowed(await room.finish(finished, { work_done: 'Tightened' }, 'technician'));
      allowed(await room.cancel(cancelled, {}, 'maintenanceManager'));
      expect(await room.news()).toEqual([]);
    });

    it('is whoever finished the job that found it, and nobody of a job without a report', async () => {
      const { id } = await room.job({ machine: 'LIFT', steps: ['Look at the chain'] });
      allowed(await room.setStep(id, 0, { result: 'not_ok', note: 'worn' }));
      const { repair, repair_id } = allowed(await room.finish(id, { work_done: 'Looked' }));
      await room.news();
      allowed(await room.setStep(repair_id, 0, { result: 'ok' }));
      allowed(await room.finish(repair_id, { work_done: 'New chain' }, 'maintenanceManager'));
      expect(titles(await room.news())).toEqual([`Priya: Forklift: ${repair} is done`]);
    });
  });

  describe('the keeper of the warehouse', () => {
    const asked = async () => {
      const { id, job_number } = await room.job({ machine: 'LIFT', parts: [['BELT', 1]] });
      const { id: draft, movement_number } = allowed(await asking(room).ask(id));
      return {
        title: `${movement_number} asks for the parts of ${job_number}`, opens: `/erp_stock_movement/${draft}`,
        message: `Forklift: It squeaks. Check the draft, hand the parts out from ${(await room.rows('erp_warehouse', { code: 'MAIN' }))[0].name} and post it.`,
      };
    };

    it('is told of parts, and the notice opens the draft', async () => {
      const notice = await asked();
      expect(await room.news()).toEqual([{ to: 'Marcus', ...notice }]);
    });

    it('is replaced by the administrators when they are banned', async () => {
      try {
        await setBanned(Marcus, true);
        const notice = await asked();
        const why = '\u2003This goes to the administrators because the warehouse has no keeper who can read it. Choose one.';
        expect(await room.news()).toEqual([{ to: ADMIN, ...notice, message: notice.message + why }]);
      } finally {
        await setBanned(Marcus, false);
      }
    });

    it('is not told when they ask themselves', async () => {
      const main = room.idOf('MAIN');
      const keptBy = (keeper: string) => room.asSystem('erp_warehouse', { id: main, keeper });
      try {
        await keptBy(Priya); // who presses it
        await asked();
        expect(await room.news()).toEqual([]);
        expect(await room.rows(NOTICE)).toEqual([]);
      } finally {
        await keptBy(Marcus);
      }
    });
  });

  describe('someone who cannot read it is replaced by the administrators', () => {
    const REPLACED =
      '\u2003This goes to the administrators because the person it is meant for is banned or has left. If the job is not finished, see who it is assigned to and who maintains the machine.';
    it('who is banned', async () => {
      const { id, job_number } = await room.job({ machine: 'LIFT', assigned_to: Priya, due_on: T(-1) });
      const { id: fault, job_number: reported } = allowed(await room.report('LIFT'));
      await room.news();
      const employee = (await room.jobOf(fault)).reported_by;
      try {
        for (const one of [Priya, employee]) await setBanned(one, true);
        await room.check();
        expect(await room.news()).toEqual([
          { to: 'Dana', title: `Forklift: ${job_number} is overdue`, message: `It squeaks. It was due on ${T(-1)}.`, opens: opens(id) },
          { to: ADMIN, title: `Forklift: ${job_number} is overdue`, message: `It squeaks. It was due on ${T(-1)}.${REPLACED}`, opens: opens(id) },
        ].sort((a, b) => (a.to < b.to ? -1 : 1)));
        allowed(await room.finish(fault, { work_done: 'Tightened' }, 'maintenanceManager'));
        expect(await room.news()).toEqual([{ to: ADMIN, title: `Forklift: ${reported} is done`, message: `It rattles. What was done: Tightened${REPLACED}`, opens: opens(fault) }]);
      } finally {
        for (const one of [Priya, employee]) await setBanned(one, false);
      }
    });

    it('who is no longer a member', async () => {
      // Somebody whom no other test needs, because leaving signs them out.
      const [{ id }] = await room.rows('sys_user', { email: 'manager@example.com' });
      const { id: job, job_number } = await room.job({ machine: 'LIFT', due_on: T(-1), assigned_to: id }, 'maintenanceManager');
      const theirs = { title: `Forklift: ${job_number} is assigned to you`, message: `It squeaks. Planned for ${T()}.`, opens: opens(job) };
      expect(await room.news()).toEqual([{ to: 'manager', ...theirs }]);
      const [membership] = await room.rows('sys_member', { user_id: id });
      await room.engine.delete('sys_member', { where: { id: membership.id }, context: { isSystem: true } });
      await room.check();
      const overdue = { title: `Forklift: ${job_number} is overdue`, message: `It squeaks. It was due on ${T(-1)}.`, opens: opens(job) };
      expect(await room.news()).toEqual([{ to: 'Dana', ...overdue }, { to: ADMIN, ...overdue, message: overdue.message + REPLACED }].sort((x, y) => (x.to < y.to ? -1 : 1)));
    });

    it('and they read why only once, also when it is written again', async () => {
      const { id, job_number } = allowed(await room.report('LIFT'));
      await room.news();
      const employee = (await room.jobOf(id)).reported_by;
      try {
        await setBanned(employee, true);
        allowed(await room.finish(id, { work_done: 'Tightened' }));
        const told = [{ to: ADMIN, title: `Forklift: ${job_number} is done`, message: `It rattles. What was done: Tightened${REPLACED}`, opens: opens(id) }];
        expect(await room.news()).toEqual(told);
        await leaveUnsent((await room.rows(NOTICE, { title: told[0].title }))[0].id);
        await room.check();
        expect(await room.news()).toEqual(told);
      } finally {
        await setBanned(employee, false);
      }
    });

    it('two of them, once', async () => {
      const { job_number } = await room.job({ machine: 'LIFT', assigned_to: Priya, due_on: T(-1) });
      try {
        for (const one of [Priya, Dana]) await setBanned(one, true);
        await room.check();
        expect(titles(await room.news())).toEqual([`${ADMIN}: Forklift: ${job_number} is overdue`]);
      } finally {
        for (const one of [Priya, Dana]) await setBanned(one, false);
      }
    });
  });

  it('a notice that was not sent within ten minutes is written again, and one that was is not', async () => {
    const { id, job_number } = allowed(await room.report('LIFT'));
    await room.news();
    const [{ id: sent, key }] = await room.rows(NOTICE);
    // As a server leaves it that stopped before it sent it.
    const leave = (created_at: string, values: object = {}) => room.engine.update(NOTICE, { told: false, created_at, ...values }, { where: { id: sent }, multi: true, context: { isSystem: true, preserveAudit: true } });
    const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
    await leave(ago(9));
    await room.check();
    expect(await room.rows(NOTICE)).toMatchObject([{ id: sent, told: false }]);
    // The second: it stopped once more, after it had taken the key away.
    for (const taken of [{}, { key: `${key}|lost` }]) {
      const [{ id: now }] = await room.rows(NOTICE);
      await room.engine.update(NOTICE, { told: false, created_at: ago(11), ...taken }, { where: { id: now }, multi: true, context: { isSystem: true, preserveAudit: true } });
      await room.check();
      expect(titles(await room.news())).toEqual([`Dana: Forklift: ${job_number} is assigned to you`]);
      expect(await room.rows(NOTICE)).toMatchObject([{ key, told: true, maintenance_job: id }]);
      expect((await room.rows(NOTICE))[0].id).not.toBe(now);
    }
    await room.check();
    expect(await room.news()).toEqual([]);
  });

  describe('old notices', () => {
    const DAY = 86_400_000;
    const asSystem = { multi: true, context: { isSystem: true, preserveAudit: true } };
    /** As if everything about the notices had happened so many days earlier. Whether they are over stays as the check has found it. */
    const daysPass = async (days: number) => {
      for (const { id, created_at, over_since } of await room.rows(NOTICE)) {
        const earlier = (moment: string) => new Date(Date.parse(moment) - days * DAY).toISOString();
        await room.engine.update(NOTICE, { created_at: earlier(created_at), ...(over_since ? { over_since: earlier(over_since) } : {}) }, { where: { id }, ...asSystem });
      }
    };
    /** What the platform does by itself every hour. */
    const sweep = async () => {
      const report = await room.stack.kernel.getService<any>('lifecycle').sweep();
      expect(report.errors).toEqual([]);
      expect(report.swept.map(({ object }: { object: string }) => object)).toContain(NOTICE);
    };
    const kinds = async () => (await room.rows(NOTICE)).map(({ key }) => key.split(/[|:]/)[0]).sort();

    it('go after 90 days, of every kind, and nothing is told again', async () => {
      const { id: finished } = allowed(await room.report('LIFT')); // it is given to Dana
      allowed(await room.finish(finished, { work_done: 'Oiled' }));
      const { id: cancelled } = allowed(await room.report('LIFT'));
      allowed(await room.cancel(cancelled));
      const { id: open } = await room.job({ machine: 'LIFT', assigned_to: Priya, parts: [['BELT', 1]] });
      allowed(await asking(room).ask(open));
      await room.news();
      const all = await kinds();
      expect(new Set(all)).toEqual(new Set(['given', 'done', 'cancelled', 'parts_asked_for']));
      await daysPass(89);
      await sweep();
      expect(await kinds()).toEqual(all);

      await daysPass(2);
      await sweep();
      expect(await kinds()).toEqual([]);
      await room.check();
      allowed(await room.change(JOB, open, { planned_for: T(3) }, 'technician'));
      expect([await room.news(), await kinds()]).toEqual([[], []]);
    });

    it('of the time before notices said when they are over get the date at the next check', async () => {
      allowed(await room.report('LIFT'));
      await room.news();
      const overSince = async () => (await room.rows(NOTICE)).map(({ over_since }) => over_since != null);
      expect(await overSince()).toEqual([true]); // said by the flow that sent it
      await room.engine.update(NOTICE, { over_since: null }, { where: { told: true }, ...asSystem });
      expect(await overSince()).toEqual([false]);
      await room.check();
      expect(await overSince()).toEqual([true]);
    });

    it('stay as long as the job is overdue since the same day, and go 90 days after it no longer is', async () => {
      const { id, job_number } = await room.job({ machine: 'LIFT', assigned_to: Dana, due_on: T(-1) });
      await room.news();
      await room.check();
      const told = [`Dana: Forklift: ${job_number} is overdue`];
      expect(titles(await room.news())).toEqual(told);
      for (let i = 0; i < 2; i++) {
        await room.check();
        await daysPass(200);
        await sweep();
        expect(await kinds()).toEqual(['overdue']);
        expect(await room.news()).toEqual([]);
      }

      // Overdue anew it is told again, and then the first notice no longer counts and the second does.
      allowed(await room.change(JOB, id, { due_on: T(1) }, 'technician'));
      await room.check();
      allowed(await room.change(JOB, id, { due_on: T(-2) }, 'technician'));
      await room.check();
      expect(titles(await room.news())).toEqual(told);
      await room.check();
      expect(await kinds()).toEqual(['overdue', 'overdue']);
      await daysPass(91);
      await sweep();
      expect(await kinds()).toEqual(['overdue']);
      await room.check();
      expect(await room.news()).toEqual([]);

      allowed(await room.finish(id, { work_done: 'Oiled' }));
      await room.check();
      await daysPass(91);
      await sweep();
      expect(await kinds()).toEqual([]);
    });

    it('stay when they were never sent', async () => {
      allowed(await room.report('LIFT'));
      await room.news();
      await room.check();
      const [{ id }] = await room.rows(NOTICE);
      await room.engine.update(NOTICE, { told: false }, { where: { id }, ...asSystem });
      await daysPass(100);
      await sweep();
      expect(await kinds()).toEqual(['given']);
    });
  });

  it('a notice that is written again goes to the administrators when its reader has been banned since', async () => {
    const { job_number } = allowed(await room.report('LIFT'));
    await room.news();
    const [{ id }] = await room.rows(NOTICE);
    await leaveUnsent(id);
    try {
      await setBanned(Dana, true);
      await room.check();
      expect(titles(await room.news())).toEqual([`${ADMIN}: Forklift: ${job_number} is assigned to you`]);
    } finally {
      await setBanned(Dana, false);
    }
  });
});

/** The language is that of the company, and not of whoever reads or writes. */
describe('Notices of maintenance in a company whose language is Chinese', () => {
  let room: Notices;
  beforeAll(async () => {
    room = await openNotices('zh-CN');
  });
  afterAll(() => room?.close());

  it('says all of it in Chinese', async () => {
    const { Priya, Dana } = room.people;
    const { id, job_number } = allowed(await room.report('LIFT', { what: '链条异响' }));
    expect(await room.news()).toMatchObject([{ to: 'Dana', title: `Forklift：${job_number} 已分配给你`, message: `链条异响。计划日期：${T()}。` }]);
    allowed(await room.finish(id, { work_done: '已拧紧' }));
    expect(await room.news()).toMatchObject([{ to: 'employee', title: `Forklift：${job_number} 已完成`, message: '链条异响。所做的工作：已拧紧' }]);
    const { id: second, job_number: cancelled } = allowed(await room.report('LIFT', { what: '链条异响' }));
    await room.news();
    allowed(await room.cancel(second, { reason: '重复报障' }));
    expect(await room.news()).toMatchObject([{ to: 'employee', title: `Forklift：${cancelled} 已取消`, message: '链条异响。取消原因：重复报障' }]);

    const { id: third, job_number: waits } = await room.job({ machine: 'LIFT', subject: '更换皮带', parts: [['BELT', 1]] });
    const { movement_number } = allowed(await asking(room).ask(third));
    const warehouse = (await room.rows('erp_warehouse', { code: 'MAIN' }))[0].name;
    expect(await room.news()).toMatchObject([
      { to: 'Marcus', title: `${movement_number} 为 ${waits} 申请备件`, message: `Forklift：更换皮带。请核对草稿，从 ${warehouse} 发放备件，然后过账。` },
    ]);

    const { job_number: late } = await room.job({ machine: 'LIFT', subject: '润滑链条', assigned_to: Priya, due_on: T(-1) });
    const overdue = { title: `Forklift：${late} 已逾期`, message: `润滑链条。到期日：${T(-1)}。` };
    const setBanned = (banned: boolean) => room.engine.update('sys_user', { id: Priya, banned }, { context: { isSystem: true } });
    await setBanned(true);
    await room.check();
    const news = await room.news();
    await setBanned(false);
    expect(news.find(({ to }) => to === 'Dana')).toMatchObject(overdue);
    expect(news.find(({ to }) => to !== 'Dana')).toMatchObject({
      title: overdue.title, message: `${overdue.message}\u2003接收人已被禁用或已离开公司，因此通知了管理员。如果工单还没有完成，请检查工单的负责人和设备的维护负责人。`,
    });

    const { id: job } = await room.job({ machine: 'LIFT', assigned_to: Dana });
    await room.news();
    const draft = await room.draft({ type: 'issue', reason: 'own_use', from: 'MAIN', lines: [{ item: 'BELT', quantity: 1 }], maintenance_job: job });
    await room.asSystem(NOTICE, { key: 'parts|1', recipient: null, title: '备件', message: 'BELT 1。', maintenance_job: job, stock_movement: draft.id });
    expect(await room.news()).toMatchObject([{ message: 'BELT 1。\u2003仓库没有可以接收通知的负责人，因此通知了管理员。请指定一位负责人。' }]);
  });
});
