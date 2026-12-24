import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AskForMaintenanceParts, PostMovement, ReverseMovement } from '../../../src/actions/index';
import { UNITS, type Role } from '../../fixtures/stock-company';
import type { Answer } from '../../kit/app';
import { expectSameStock, refusedWith, type Stage } from '../../movements/storyteller';
import { dayAt } from '../../oracle/calendar';
import { createWorkshop, type Workshop as Model } from '../../oracle/maintenance';
import { furnish, playWorkshop, workplace, workshopStory, type Name, type WorkshopStep } from '../../oracle/maintenance-story';
import { reversing } from '../../reverse/reversing';
import { openWorkshop, type MachineCode } from '../workshop';
import { asking } from './asking';

/** Which stories: `STORIES=20 FROM_SEED=100 pnpm vitest run test/equipment/parts/stories.test.ts` tells others. */
const SEEDS = Array.from({ length: Number(process.env.STORIES ?? 3) }, (_, i) => Number(process.env.FROM_SEED ?? 1) + i);
const DAYS = 120;
const DAY = 86_400_000;
const ROLES: Record<Name, Role> = {
  Emil: 'employee', Eva: 'employee', Priya: 'technician', Tom: 'technician', Dana: 'maintenanceManager', Marcus: 'clerk', Sofia: 'manager',
};
const UNIT_OF: Record<string, string> = { piece: UNITS.piece, litre: UNITS.litre, box: UNITS.box, gallon: UNITS.usGallon };

/**
 * Four months in a workshop, played on the app and on the second calculation: what is asked for, handed out, brought back and reversed is done in both, and after every
 * step the two hold the same. What other cards build (the check, Start, Finish, Cancel, Reopen) is done in the second calculation alone, and the jobs of the app are
 * then written as they are there.
 */
describe('Random parts of maintenance jobs come out as the second calculation has them', () => {
  let room: Awaited<ReturnType<typeof openWorkshop>>;
  let parts: ReturnType<typeof asking>;
  const places = workplace('2025-01-01');

  beforeAll(async () => {
    room = await openWorkshop();
    parts = asking(room);
    for (const { code } of places.machines) {
      const [there] = await room.rows('erp_equipment', { code });
      if (!there) room.know(code, (await room.create('maintenanceManager', 'erp_equipment', { code, name: code, responsible: room.people.Dana })).id);
    }
    await room.create('masterData', 'erp_item_unit', { item: room.idOf('BELT'), unit: UNITS.box, base_units_per_unit: 5 });
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(() => vi.useRealTimers());

  it.each(SEEDS)('seed %i', async (seed) => {
    const today = dayAt(Date.now() - (DAYS + 5) * DAY, 'UTC');
    const story = workshopStory({
      seed, today, days: DAYS,
      kinds: { standstills: false, faults: false, 'plan changes': false, 'machines that rest': false, 'machines that come and go': false, 'extra steps': false },
    });
    let moment = story[0].at;
    vi.useFakeTimers({ toFake: ['Date'], now: moment });
    const model = createWorkshop({ now: () => moment });
    furnish(model, workplace(today));

    const documents: Stage['documents'] = new Map();
    const jobs = new Map<string, string>();
    /** The parts of the app by the numbers that the second calculation gives them. */
    const partIds = new Map<string, string>();
    const nameOf = (names: Iterable<[string, string]>, id: string | null) => (id == null ? null : [...names].find(([, one]) => one === id)![0]);
    const unitOf = (item: string, unit?: string | null) => (unit ? UNIT_OF[unit] : item === 'OIL' ? UNITS.litre : UNITS.piece);

    const statuses = new Map<string, string>();
    /** Writes a job of the second calculation into the app, as it is there now. */
    const writeJob = async (name: string) => {
      const { equipment, status, parts: wanted } = model.job(name);
      if (!jobs.has(name)) {
        jobs.set(name, (await room.job({ machine: equipment as MachineCode })).id);
        for (const [position, { part, item, quantity, unit }] of wanted.entries()) {
          const values = { maintenance_job: jobs.get(name), item: room.idOf(item), quantity: Number(quantity), unit: unitOf(item, unit), position };
          partIds.set(`${name} ${part}`, (await room.asSystem('erp_maintenance_job_part', values)).id);
        }
      }
      if ((statuses.get(name) ?? 'open') !== status) await room.asSystem('erp_maintenance_job', { id: jobs.get(name), status: status.replace(' ', '_') });
      statuses.set(name, status);
    };
    /** One without parts is written once somebody gives it one. */
    const followJobs = async () => {
      for (const name of model.jobs()) if (jobs.has(name) || model.job(name).parts.length > 0) await writeJob(name);
    };

    const saveMovement = async ({ id, type, reason, date, from, to, lines, job, equipment }: Extract<WorkshopStep, { do: 'save a movement' }>['movement'], by: Role) => {
      const names = { maintenance_job: job && jobs.get(job), equipment: equipment && room.idOf(equipment) };
      const old = documents.get(id);
      if (!old) {
        const draft = await room.draft({ type, reason: reason?.replace(' ', '_'), date, from, to, ...names, lines: [] }, by);
        documents.set(id, { id: draft.id, whole: true });
      }
      const movement = documents.get(id)!.id;
      const there = await room.rows('erp_stock_movement_line', { stock_movement: movement });
      const said = lines as { item: string; quantity: string | number; unit?: string; line?: number }[];
      for (const { id: line, line_number } of there) if (!said.some((one) => one.line === line_number)) expect(await parts.removeLine(line, by)).toMatchObject({ ok: true });
      for (const { item, quantity, unit, line } of said) {
        const same = there.find(({ line_number }) => line_number === line);
        const values = { quantity: Number(quantity), unit: unitOf(item, unit) };
        expect(same ? await room.editLine(same.id, values, by) : await room.addLine(movement, { item, ...values }, by)).toMatchObject({ ok: true });
      }
      return { ok: true };
    };

    /** Does in the app what a person of the story does, or answers nothing where another card builds it. */
    const inTheApp = async (step: WorkshopStep): Promise<{ ok: boolean } | undefined> => {
      const by = ROLES[step.by];
      if (step.do === 'add a part') await writeJob(step.job);
      /** The app has no word for a person who may not. */
      const said = (answer: Answer, refusals: object = {}) => refusedWith(answer, [...Object.keys(refusals), 'PERMISSION_DENIED']);
      switch (step.do) {
        case 'add a part': {
          const { item, quantity, unit } = step.part;
          const answer = await parts.addPart(jobs.get(step.job)!, item, Number(quantity), { unit: unitOf(item, unit) }, by);
          if (answer.ok) partIds.set(`${step.job} next`, (answer.data.record ?? answer.data).id);
          return { ok: answer.ok };
        }
        case 'remove a part': return { ok: (await parts.removePart(partIds.get(`${step.job} ${step.part}`)!, by)).ok };
        case 'ask for parts': {
          const answer = await parts.ask(jobs.get(step.job)!, by, step.warehouse);
          // The second calculation makes nothing and says so. The app says it with a refusal.
          if (answer.code === 'NOTHING_TO_ASK_FOR') return { ok: true };
          if (answer.ok) documents.set('next', { id: answer.data.id, whole: true });
          return said(answer, AskForMaintenanceParts.refusals);
        }
        case 'save a movement': return saveMovement(step.movement, by);
        case 'post': return said(await room.post(documents.get(step.movement)!.id, by), PostMovement.refusals);
        // By the stock manager, who may delete a draft that somebody else made. The second calculation does not ask who does it.
        case 'delete a movement': return { ok: (await parts.remove(documents.get(step.movement)!.id)).ok };
        case 'reverse': {
          const answer = await reversing(room).reverse(documents.get(step.movement)!.id, { movement_date: dayAt(step.at, 'UTC') }, by);
          if (answer.ok) documents.set(step.as, { id: answer.data.id, whole: true });
          return said(answer, ReverseMovement.refusals);
        }
      }
    };

    /** The database here adds up in binary: 15.521 comes out a hair less. The app shows five decimals. */
    const rounded = (sum: unknown) => Math.round(Number(sum) * 1e5) / 1e5;
    /** What was taken and what was brought back, by job or by machine and by item. */
    const numbers = async (about: 'maintenance_job' | 'equipment', names: Iterable<[string, string]>) => {
      const found: Record<string, number> = {};
      for (const [dataset, measure] of [['erp_parts_taken', 'taken'], ['erp_parts_brought_back', 'brought_back']]) {
        const { data } = await parts.numbers('technician', dataset, measure, [about, 'item_code'], {});
        // The rows show the machine's name and the job's number, and beside them the platform answers the ids.
        for (const [i, row] of data.rows.entries()) {
          const id = data.drillRawRows[i][about];
          if (id != null) found[`${nameOf(names, id)} ${measure} ${row.item_code}`] = rounded(row[measure]);
        }
      }
      return found;
    };
    const expected = (names: string[], of: (name: string) => ReturnType<Model['takenAndBroughtBackOnJob']>) =>
      Object.fromEntries(names.flatMap((name) => {
        const { taken, broughtBack } = of(name);
        return [...Object.entries(taken).map(([item, quantity]) => [`${name} taken ${item}`, Number(quantity)]), ...Object.entries(broughtBack).map(([item, quantity]) => [`${name} brought_back ${item}`, Number(quantity)])];
      }));

    const expectTheSame = async (about: string, moves: boolean) => {
      const documentIds = [...documents].map(([name, { id }]): [string, string] => [name, id]);
      const lines = await room.rows('erp_stock_movement_line');
      const linesOf = (movement: string) => lines.filter(({ stock_movement }) => stock_movement === movement).sort((a, b) => a.line_number - b.line_number);
      const inApp = (await room.rows('erp_stock_movement')).map((row) => [nameOf(documentIds, row.id), {
        status: row.status, equipment: room.codeOf(row.equipment), job: nameOf(jobs, row.maintenance_job), date: String(row.movement_date).slice(0, 10),
        lines: linesOf(row.id).map(({ line_number, item, quantity, unit }) => [line_number, room.codeOf(item), Number(quantity), unit]),
      }]);
      expect(Object.fromEntries(inApp), about).toEqual(Object.fromEntries(model.movements().map((name) => {
        const { status, equipment, job, date, lines: said } = model.movement(name);
        return [name, { status, equipment, job, date, lines: said.map(({ line, item, quantity, unit }) => [line, item, Number(quantity), unitOf(item, unit)]) }];
      })));

      const lineNames = new Map(lines.map(({ id, stock_movement, line_number }) => [id, { movement: nameOf(documentIds, stock_movement)!, line: line_number }]));
      const reversed = new Set(model.movements().filter((name) => model.movement(name).status === 'reversed'));
      const askedOn = (line: string | null) => {
        const asked = line == null ? null : (lineNames.get(line) ?? null);
        return asked && !reversed.has(asked.movement) ? asked : null;
      };
      const partsInApp = new Map((await room.rows('erp_maintenance_job_part')).map((row) => [row.id, { item: room.codeOf(row.item), quantity: Number(row.quantity), asked: askedOn(row.movement_line) }]));
      const numbered = new Map((await room.rows('erp_stock_movement')).map(({ id, movement_number }) => [id, movement_number]));
      for (const { movement_line, asked_document } of await room.rows('erp_maintenance_job_part'))
        expect(asked_document ?? null, about).toBe(movement_line == null ? null : numbered.get(lines.find(({ id }) => id === movement_line)?.stock_movement));
      const partsInModel = model.jobs().flatMap((name) => model.job(name).parts.map(({ part, item, quantity, asked }) => [partIds.get(`${name} ${part}`), { item, quantity: Number(quantity), asked }] as const));
      expect(Object.fromEntries(partsInApp), about).toEqual(Object.fromEntries(partsInModel));

      if (!moves) return;
      expect(await numbers('maintenance_job', jobs), about).toEqual(expected(model.jobs(), (name) => model.takenAndBroughtBackOnJob(name)));
      const machines = places.machines.map(({ code }): [string, string] => [code, room.idOf(code)]);
      expect(await numbers('equipment', machines), about).toEqual(expected(places.machines.map(({ code }) => code), (code) => model.takenAndBroughtBackOnEquipment(code)));
      expect(await room.onHand(), about).toEqual(Object.fromEntries(model.balances().filter(({ onHand }) => Number(onHand) !== 0).map(({ item, warehouse, onHand }) => [`${item} ${warehouse}`, Number(onHand)])));
    };

    const done: Record<string, number> = {};
    for (const [index, step] of story.entries()) {
      moment = step.at;
      vi.setSystemTime(moment);
      const about = `step ${index}, ${JSON.stringify(step)}`;
      const answer = await inTheApp(step);
      const said = playWorkshop(model, step);
      if (!answer) {
        await followJobs();
        continue;
      }
      expect(answer.ok, `${about}: the second calculation says ${JSON.stringify(said)}`).toBe(said.ok);
      if (step.do === 'add a part' && said.ok) partIds.set(`${step.job} ${model.job(step.job).parts.at(-1)!.part}`, partIds.get(`${step.job} next`)!);
      if (step.do === 'ask for parts' && said.ok && 'made' in said && said.made!.length > 0) {
        expect(documents.has('next'), about).toBe(true);
        documents.set(said.made![0], documents.get('next')!);
      }
      documents.delete('next');
      if (said.ok) done[step.do] = (done[step.do] ?? 0) + 1;
      // Neither a part nor a draft that is saved or deleted moves anything. A draft that is made is looked at all the same.
      await expectTheSame(about, ['ask for parts', 'post', 'reverse'].includes(step.do));
    }
    // Every story has some of these, whatever the day it begins on. Reversals, deleted drafts and parts taken off are in most.
    expect(Math.min(done['ask for parts'], done['save a movement'], done.post)).toBeGreaterThan(3);
    // It asks for the balances, the ledger and the counts, which this model has too.
    await expectSameStock(room, model as unknown as Parameters<typeof expectSameStock>[1], documents);
  }, 180_000);
});
