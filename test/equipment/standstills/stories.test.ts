import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Answer } from '../../kit/app';
import { createWorkshop, type Cause, type WorkshopAnswer } from '../../oracle/maintenance';
import { dice, nameOnFailure } from '../../oracle/story';
import type { MachineCode } from '../workshop';
import { MINUTE, openStandstills, type Standing } from './bench';

/** `STORIES=40 FROM_SEED=100 pnpm vitest run test/equipment/standstills/stories.test.ts` tells others. */
const SEEDS = Array.from({ length: Number(process.env.STORIES ?? 3) }, (_, i) => Number(process.env.FROM_SEED ?? 1) + i);
const LENGTH = 120;
const ZONE = 'America/New_York';
const CODES: MachineCode[] = ['SAW', 'VAN', 'LIFT'];
const PRIYA = { user: 'Priya', sets: ['technician' as const] };
const DANA = { user: 'Dana', sets: ['maintenance manager' as const] };
const HOUR = 60 * MINUTE;

/**
 * Random standstills on three machines, begun and ended with a job and without, entered, corrected and deleted, while machines go to rest and the check runs. The app
 * and the second calculation (test/oracle/README.md) give the same answer to every step and hold the same after it. The clocks change in the middle of the story.
 */
describe('Random standstills come out as the second calculation has them', () => {
  let room: Standing;
  beforeAll(async () => {
    room = await openStandstills(ZONE);
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    await room.empty();
    vi.useFakeTimers({ toFake: ['Date'] });
  });
  afterEach(() => vi.useRealTimers());

  it.each(SEEDS)('seed %i', async (seed) => {
    nameOnFailure({ seed }, 'standstills');
    const { between, chance, pick } = dice(seed);
    let now = Date.parse(pick(['2026-10-25T09:00:10-04:00', '2026-03-01T09:00:10-05:00']));
    const model = createWorkshop({ timeZone: ZONE, now: () => now });
    for (const code of CODES) expect(model.saveEquipment({ code, responsible: 'Dana' })).toEqual({ ok: true });
    /** The id in the app of each job of the second calculation. */
    const jobs = new Map<string, string>();
    const unfinished = () => model.jobs().map((id) => model.job(id)).filter(({ status }) => status === 'open' || status === 'in progress');

    type Step = [told: string, inApp: () => Promise<Answer>, inModel: () => WorkshopAnswer];
    const moment = () => now - between(0, 300) * MINUTE + between(0, 59) * 1000;
    const next = (): Step => {
      const machine = pick(CODES);
      const cause = pick(['breakdown', 'maintenance', 'other'] as Cause[]);
      const since = chance(0.4) ? undefined : moment() + (chance(0.05) ? 400 * MINUTE : 0);
      const withSince = since === undefined ? {} : { since };
      const inApp = since === undefined ? {} : { since: room.iso(since) };
      const again = { ...(chance(0.6) ? { runs_again: true, runs_since: since } : {}) };
      const all = model.standstills();
      const open = unfinished();
      const kinds: [share: number, step: () => Step | undefined][] = [
        [4, () => [`${machine} stands still ${since}`, () => room.standsStill(machine, { cause, ...inApp }), () => model.standsStill(machine, { cause, ...withSince }, PRIYA)]],
        [4, () => [`${machine} runs again ${since}`, () => room.runsAgain(machine, inApp), () => model.runsAgain(machine, withSince, PRIYA)]],
        [2, () => {
          const from = since ?? now;
          return [`a fault on ${machine} ${from}`, () => room.report(machine, { since: from }), () => model.reportFault({ equipment: machine, what: 'It stopped', standsStillSince: from }, PRIYA)];
        }],
        [2, () => {
          if (!open.length) return undefined;
          const { id } = pick(open);
          const answer = again.runs_again ? { runsAgain: (since ?? true) as number | true } : {};
          return [
            `${id} is finished ${JSON.stringify(again)}`,
            () => room.finish(jobs.get(id)!, again.runs_again ? { runs_again: true, ...(since === undefined ? {} : { runs_since: room.iso(since) }) } : {}),
            () => model.finishJob(id, { workDone: 'Repaired', ...answer }, PRIYA),
          ];
        }],
        [1, () => {
          const ready = open.filter(({ status }) => status === 'open');
          if (!ready.length) return undefined;
          const { id } = pick(ready);
          return [`${id} is started`, () => room.press('erp_maintenance_job', 'erp_start_maintenance', jobs.get(id)!, 'technician', { stands_still: true }), () => model.startJob(id, { stops: true }, PRIYA)];
        }],
        [4, () => {
          const from = moment() - between(0, 10) * HOUR;
          const to = chance(0.15) ? undefined : from + between(chance(0.1) ? 0 : 1, 200) * MINUTE;
          return [`${machine} from ${from} to ${to}`, () => room.enter(machine, from, to ?? null, { cause }), () => model.enterStandstill({ equipment: machine, from, to, cause }, DANA)];
        }],
        [3, () => {
          if (!all.length) return undefined;
          const { id, equipment, from, to } = pick(all.slice(-6));
          const patch = { ...(chance(0.5) ? { from: from + between(-40, 40) * MINUTE } : {}), ...(to !== null && chance(0.6) ? { to: to + between(-40, 40) * MINUTE } : {}), cause };
          const values = { cause, ...(patch.from === undefined ? {} : { started_at: patch.from }), ...(patch.to === undefined ? {} : { ended_at: patch.to }) };
          return [`${id} becomes ${JSON.stringify(patch)}`, async () => room.correct(await inAppOf(equipment, from), values), () => model.correctStandstill(id, patch, DANA)];
        }],
        [1, () => {
          if (!all.length) return undefined;
          const { id, equipment, from } = pick(all);
          return [`${id} is deleted`, async () => room.call('maintenanceManager', 'DELETE', `/data/erp_equipment_standstill/${await inAppOf(equipment, from)}`), () => model.deleteStandstill(id, DANA)];
        }],
        [2, () => {
          const { active } = model.equipment(machine);
          // That a machine with an unfinished job stays active is card 3's.
          if (active && (chance(0.6) || open.some(({ equipment }) => equipment === machine))) return undefined;
          return [`${machine} is ${active ? 'inactive' : 'active'}`, () => room.activate(machine, !active), () => model.saveEquipment({ code: machine, responsible: 'Dana', active: !active }, DANA)];
        }],
        [1, () => ['the check', async () => (await room.check(), { ok: true, status: 200, data: {} }), () => model.checkMaintenance()]],
      ];
      return pick(kinds.flatMap(([share, step]) => Array<typeof step>(share).fill(step)))() ?? next();
    };
    const inAppOf = async (equipment: string, from: number) => (await room.standstills()).find((one) => one.equipment === equipment && one.from === from)!.id;

    let [done, refused] = [0, 0];
    for (let i = 0; i < LENGTH; i++) {
      now += between(0, chance(0.2) ? 24 * 3600 : 5400) * 1000;
      vi.setSystemTime(now);
      const [told, inApp, inModel] = next();
      const answer = await inApp();
      const expected = inModel();
      const step = `step ${i}, ${new Date(now).toISOString()}, ${told}`;
      expect(answer.ok, `${step}: the app says ${answer.message}, the second calculation ${JSON.stringify(expected)}`).toBe(expected.ok);
      if (answer.ok) done++;
      else refused++;
      if (expected.ok && 'made' in expected && expected.made?.length && told.startsWith('a fault')) jobs.set(expected.made[0], answer.data.id);

      const same = ({ equipment, from, to, hours, cause, job }: { equipment: string; from: number; to: number | null; hours: unknown; cause: string; job: string | null }) =>
        ({ equipment, from, to, hours: hours === null ? null : Number(hours), cause, job });
      expect((await room.standstills()).map(same), step).toEqual(model.standstills().map((one) => same({ ...one, job: one.job && jobs.get(one.job)! })));
      expect(await Promise.all(CODES.map(room.standingSince)), step).toEqual(CODES.map((code) => model.equipment(code).standingSince));
      const say = new Map((await room.rows('erp_maintenance_job')).map(({ id, machine_stands_still }) => [id, Boolean(machine_stands_still)]));
      for (const { id, machineStandsStill } of unfinished()) expect(say.get(jobs.get(id)!), `${step}: ${id}`).toBe(machineStandsStill);
    }
    expect(done).toBeGreaterThan(30);
    expect(refused).toBeGreaterThan(10);
    expect((await room.byMonth()).map(({ standstills: _, ...row }) => row)).toEqual(
      model.standstillsByMonth().map((row) => ({ ...row, hours: Number(row.hours) })).sort((a, b) => (`${a.month} ${a.equipment}` < `${b.month} ${b.equipment}` ? -1 : 1)),
    );
  }, 180_000);
});
