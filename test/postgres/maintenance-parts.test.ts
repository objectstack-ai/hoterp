import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asking } from '../equipment/parts/asking';
import { runWorkshop } from '../equipment/workshop';
import type { User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { ledgerDifferences } from '../kit/ledger';

const TABLES = {
  balance: { object: 'erp_stock_balance', quantity: 'on_hand' },
  ledger: { object: 'erp_stock_ledger', quantity: 'quantity' },
  keys: [['item', 'item'], ['warehouse', 'warehouse'], ['batch', 'batch']] as [string, string][],
};
const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));
const ROUNDS = 20;

/** Rules 172 and 173 of docs/stages/06-equipment/design.md with several people at once. */
describe('Parts that several people ask for, change and hand out at once', () => {
  let room: Awaited<ReturnType<typeof runWorkshop>>;
  let parts: ReturnType<typeof asking>;
  let technicians: User[];
  let clerks: User[];
  beforeAll(async () => {
    room = await runWorkshop();
    parts = asking(room);
    [technicians, clerks] = [await room.app.users(20, 'erp_technician'), await room.app.users(2, 'erp_stock_clerk')];
  });
  afterAll(async () => {
    if (room) expect(await ledgerDifferences(room.app.database, TABLES)).toEqual([]);
    await room?.close();
  });
  /** What a job asks for, each part with the line that it names. Every link leads to a line of the same item, and no two to the same one. */
  const links = async (job: string) => {
    const wanted = await room.partsOf('erp_maintenance_job', job);
    const lines = await Promise.all(wanted.map(async ({ movement_line }) => (movement_line ? (await room.rows('erp_stock_movement_line', { id: movement_line }))[0] : null)));
    expect(lines.map((line, i) => line && line.item === wanted[i].item)).toEqual(lines.map((line) => line && true));
    const linked = lines.filter(Boolean).map((line) => line!.id);
    expect(new Set(linked).size).toBe(linked.length);
    return wanted.map((part, i) => ({ quantity: Number(part.quantity), asked: lines[i] && Number(lines[i]!.quantity) }));
  };

  it('EX-06-54 Two people ask for the parts at once', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { id } = await room.job({ machine: 'SAW', parts: [['BELT', 1]] });
      expect(outcomes(await allAtOnce(technicians.slice(0, 2), (by) => parts.ask(id, by))), `round ${round}`).toEqual({ ok: 1, NOTHING_TO_ASK_FOR: 1 });
      expect(await parts.draftsOf(id), `round ${round}`).toEqual([[['BELT', 1]]]);
      expect(await room.rows('erp_maintenance_notice', { maintenance_job: id, recipient: room.people.Marcus }), `round ${round}`).toHaveLength(1);
    }
  });

  it('twenty people ask for the parts of one job, and there is one draft with each part once', async () => {
    const { id } = await room.job({ machine: 'LIFT', parts: [['BELT', 1], ['FILTER', 2], ['OIL', 3]] });
    expect(outcomes(await allAtOnce(technicians, (by) => parts.ask(id, by)))).toEqual({ ok: 1, NOTHING_TO_ASK_FOR: 19 });
    expect(await parts.draftsOf(id)).toEqual([[['BELT', 1], ['FILTER', 2], ['OIL', 3]]]);
  });

  it('twenty people ask for the parts of twenty jobs, and nobody waits in a circle', async () => {
    const jobs: { id: string }[] = [];
    for (const _ of technicians) jobs.push(await room.job({ machine: 'SAW', parts: [['BELT', 1], ['FILTER', 2]] }));
    expect(outcomes(await allAtOnce(technicians, (by, i) => parts.ask(jobs[i].id, by)))).toEqual({ ok: 20 });
    for (const { id } of jobs) expect(await parts.draftsOf(id)).toEqual([[['BELT', 1], ['FILTER', 2]]]);
  });

  it('a part is changed or deleted while it is asked for: it is asked for as it then is, or stays as it was asked for', async () => {
    const seen = new Set<string>();
    for (let round = 0; round < ROUNDS; round++) {
      const { id } = await room.job({ machine: 'SAW', parts: [['BELT', 1], ['FILTER', 2]] });
      const belt = await parts.partNamed(id, 'BELT');
      const deletes = round % 2 === 1;
      const [asked, changed] = await Promise.all([
        parts.ask(id, technicians[0]),
        later((round % 10) * 6).then(() => (deletes ? parts.removePart(belt.id, technicians[1]) : parts.changePart(belt.id, { quantity: 5 }, technicians[1]))),
      ]);
      expect(asked, `round ${round}: ${asked.message}`).toMatchObject({ ok: true });
      if (!changed.ok) expect(changed, `round ${round}`).toMatchObject({ status: 409, message: expect.stringContaining('BELT has been asked for on') });
      const filter = { quantity: 2, asked: 2 };
      const first = !changed.ok ? [{ quantity: 1, asked: 1 }] : deletes ? [] : [{ quantity: 5, asked: 5 }];
      expect(await links(id), `round ${round}, ${changed.ok ? 'changed first' : 'asked for first'}`).toEqual([...first, filter]);
      seen.add(`${deletes ? 'deleted' : 'changed'} ${changed.ok ? 'before' : 'too late'}`);
    }
    expect([...seen].filter((one) => one.endsWith('too late')).length, 'the race was one').toBeGreaterThan(0);
  });

  it('a draft or its line is deleted while its parts are asked for again: every part ends up on one draft or on none', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { id } = await room.job({ machine: 'SAW', parts: [['BELT', 1], ['FILTER', 2]] });
      const { data: first } = await parts.ask(id, technicians[0]);
      const belt = await parts.partNamed(id, 'BELT');
      const [removed, again] = await Promise.all([
        round % 2 ? parts.remove(first.id) : parts.removeLine(belt.movement_line, clerks[0]),
        later((round % 10) * 6).then(() => parts.ask(id, technicians[1])),
      ]);
      expect(removed, `round ${round}: ${removed.message}`).toMatchObject({ ok: true });
      if (!again.ok) expect(again, `round ${round}`).toMatchObject({ code: 'NOTHING_TO_ASK_FOR' });
      // What was not asked for again in the race can be asked for now.
      await parts.ask(id, technicians[1]);
      expect(await links(id), `round ${round}`).toEqual([{ quantity: 1, asked: 1 }, { quantity: 2, asked: 2 }]);
      expect((await parts.draftsOf(id)).flat().sort(), `round ${round}`).toEqual([['BELT', 1], ['FILTER', 2]]);
    }
  });

  it('one enters a job on a draft while another enters a machine: the machine is that of the job', async () => {
    const { id: maintenance_job } = await room.job({ machine: 'LIFT' });
    for (let round = 0; round < ROUNDS; round++) {
      const { id } = await room.draft({ type: 'issue', reason: 'own_use', from: 'MAIN', lines: [{ item: 'OIL', quantity: 1 }] });
      const values = [{ maintenance_job }, { equipment: room.idOf('SAW') }];
      const saved = await allAtOnce(clerks, (by, i) => by.call('PATCH', `/data/erp_stock_movement/${id}`, values[i]));
      expect(outcomes(saved), `round ${round}`).toEqual({ ok: 2 });
      expect((await room.rows('erp_stock_movement', { id }))[0], `round ${round}`).toMatchObject({ maintenance_job, equipment: room.idOf('LIFT') });
    }
  });

  it('EX-06-38 what is handed out and brought back adds up the same on this database', async () => {
    await room.receive('MAIN', [{ item: 'OIL', quantity: 200 }]);
    const { id } = await room.job({ machine: 'VAN', parts: [['OIL', 0.1]] });
    for (let i = 0; i < 3; i++) await parts.addPart(id, 'OIL', 0.1);
    const { data: draft } = await parts.ask(id);
    expect(await room.post(draft.id)).toMatchObject({ ok: true });
    await room.receive('MAIN', [{ item: 'OIL', quantity: 0.3 }], { reason: 'brought_back', maintenance_job: id });
    const both = { taken: { OIL: 0.4 }, broughtBack: { OIL: 0.3 }, used: { OIL: 0.1 } };
    expect([await parts.onJob(id), await parts.onMachine('VAN')]).toEqual([both, both]);
  });
});
