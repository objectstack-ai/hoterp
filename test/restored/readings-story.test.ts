import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openMeters, READING, type Meters } from '../equipment/meters/bench';
import { day as T } from '../fixtures/stock-company';
import { createWorkshop } from '../oracle/maintenance';
import { dice } from '../oracle/story';
import { ownerOf } from './bin';

const STEPS = 80;

/** Rules 25a and 154: a meter is read, replaced, and readings are deleted and restored in any order. The second calculation says after each step what comes back and what the machine shows. */
describe('Readings that come back are what the second calculation has', () => {
  let room: Meters;
  let owner: Awaited<ReturnType<typeof ownerOf>>;
  beforeAll(async () => {
    room = await openMeters();
    owner = await ownerOf(room);
  });
  afterAll(() => room?.close());

  // Others: seeds 4 to 15 agree too, but in 5, 9 and 10 fewer restores are refused than this asks for.
  it.each([2, 3])('seed %i', async (seed) => {
    await room.empty();
    const { between, chance, pick } = dice(seed);
    const model = createWorkshop({ now: () => Date.now() });
    expect(model.saveEquipment({ code: 'VAN', name: 'Van', meter: 'kilometres' } as never)).toMatchObject({ ok: true });
    /** The readings that there were, by their name in the model. */
    const ids = new Map<string, string>();
    const gone: string[] = [];
    const happened: Record<string, number> = {};
    for (let step = 0; step < STEPS; step++) {
      const there = model.readings('VAN');
      const value = Math.max(0, Number(there.at(-1)?.value ?? 100) + between(-30, 60));
      const what = pick(['read', 'read', 'read', 'delete', 'delete', 'restore', 'restore', 'restore', chance(0.4) ? 'replace' : 'read'] as const);
      let wanted: { ok: boolean };
      let answer: { ok: boolean; status?: number; message?: string };
      let which = '';
      if (what === 'read') {
        const on = T(-between(0, 3));
        answer = await room.read('VAN', value, on);
        wanted = model.enterReading({ equipment: 'VAN', value, day: on } as never);
      } else if (what === 'replace') {
        answer = await room.replace('VAN', value, 0);
        wanted = model.replaceMeter('VAN', { last: value, first: 0 } as never);
      } else if (what === 'delete') {
        if (!there.length) continue;
        which = pick(there).id;
        answer = await room.remove(ids.get(which)!);
        wanted = model.deleteReading(which);
        if (wanted.ok) gone.push(which);
      } else {
        const inBin = gone.filter((id) => !there.some((one) => one.id === id));
        if (!inBin.length) continue;
        which = pick(inBin);
        answer = await owner.restore(READING, ids.get(which)!);
        wanted = model.restoreReading(which);
      }
      const about = `step ${step}: ${what} ${which} ${value}, the model ${JSON.stringify(wanted)}, the app ${answer.status} ${answer.message}`;
      expect(answer.ok, about).toBe(wanted.ok);
      if (!answer.ok) expect(answer.status, about).toBeLessThan(500);
      const [now, app] = [model.readings('VAN'), await room.readings('VAN')];
      expect(app.map(({ read_on, value, run, carried_over, new_meter }) => [read_on, value, run, carried_over, new_meter]), about)
        .toEqual(now.map(({ day, value, run, carried, newMeter }) => [day, Number(value), Number(run), Number(carried), newMeter]));
      now.forEach(({ id }, i) => ids.has(id) ? expect(app[i].id, about).toBe(ids.get(id)) : ids.set(id, app[i].id));
      const newest = now.at(-1);
      expect(await room.shows('VAN'), about).toEqual({ value: newest ? Number(newest.value) : null, run: newest ? Number(newest.run) : null, on: newest?.day ?? null });
      const key = `${what} ${answer.ok ? 'done' : 'refused'}`;
      happened[key] = (happened[key] ?? 0) + 1;
    }
    console.log(`seed ${seed}`, JSON.stringify(happened));
    expect(happened['restore done']).toBeGreaterThan(2);
    expect(happened['restore refused']).toBeGreaterThan(2);
  });
});
