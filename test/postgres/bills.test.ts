import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UNITS } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { onThisMachine } from '../kit/in-time';
import { runWorkshop } from '../making/workshop';

const BILL = 'erp_bill_of_materials';
const LINE = 'erp_bill_of_materials_line';

// Rules 101 to 103 of docs/stages/04/design.md with several people at once.
describe('bills of materials on PostgreSQL', () => {
  let room: Awaited<ReturnType<typeof runWorkshop>>;
  let people: User[];
  beforeAll(async () => {
    room = await runWorkshop();
    people = await room.app.users(5, 'erp_production');
  });
  afterAll(() => room?.close());

  const activate = (id: string, by: User) => room.press(BILL, 'erp_activate_bill', id, by);
  /** The versions of an item in their order, each with its status. */
  const versionsOf = async (item: string) =>
    (await room.rows(BILL, { item: room.idOf(item) })).sort((a, b) => a.version - b.version).map(({ version, status }) => [Number(version), status]);
  /** An item of its own for a test, so that no other test has a version of it. */
  const newItem = async (code: string) => {
    room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: UNITS.piece, decimals: 0 })).id);
    return code;
  };

  it('EX-04-11 five versions at once', async () => {
    for (let round = 1; round <= 5; round++) {
      const item = await newItem(`ROUND-${round}`);
      const drafts: string[] = [];
      for (const _ of people) drafts.push((await room.draftBill({ item, lines: [{ item: 'LEG', quantity: 1 }], operations: [{ operation_number: 10, name: 'Assemble' }] })).id);
      expect(outcomes(await allAtOnce(people, (by, i) => activate(drafts[i], by))), item).toEqual({ ok: 5 });
      const versions = await versionsOf(item);
      expect(versions.map(([version]) => version)).toEqual([1, 2, 3, 4, 5]);
      expect(versions.map(([, status]) => status).sort()).toEqual(['active', 'retired', 'retired', 'retired', 'retired']);
      const [{ active_key }] = await room.rows(BILL, { item: room.idOf(item), status: 'active' });
      expect(active_key).toBe(room.idOf(item));
    }
  });

  it('five people activate the same draft: one does it, and the others learn that it is active', async () => {
    const item = await newItem('SAME');
    const { id, lines } = await room.draftBill({ item, lines: [{ item: 'SCREW', quantity: 1, unit: UNITS.box }] });
    expect(outcomes(await allAtOnce(people, (by) => activate(id, by)))).toEqual({ ok: 1, BILL_ALREADY_ACTIVE: 4 });
    expect((await room.rows(LINE, { id: lines[0] })).map(({ base_quantity }) => Number(base_quantity))).toEqual([200]);
  });

  it('five people press New Version, and five enter a bill of the same product: no version number is there twice', async () => {
    const item = await newItem('NUMBERS');
    const { id } = await room.draftBill({ item, lines: [{ item: 'LEG', quantity: 1 }, { item: 'TOP', quantity: 1 }] });
    expect(await activate(id, people[0])).toMatchObject({ ok: true });
    const answers = await allAtOnce([...people, ...people], (by, i) => (i < 5
      ? room.press(BILL, 'erp_new_bill_version', id, by)
      : by.call('POST', `/data/${BILL}`, { item: room.idOf(item) })));
    expect(outcomes(answers)).toEqual({ ok: 10 });
    expect((await versionsOf(item)).map(([version]) => version)).toEqual(Array.from({ length: 11 }, (_, i) => i + 1));
    for (const { data } of answers.slice(0, 5)) expect(await room.rows(LINE, { bill: data.id })).toHaveLength(2);
  });

  it('a line that is saved while somebody activates is part of it or refused', async () => {
    const item = await newItem('LINES');
    for (let round = 0; round < 10; round++) {
      const { id } = await room.draftBill({ item, lines: [{ item: 'LEG', quantity: 1 }] });
      const [activated, ...saved] = await allAtOnce(people, (by, i) => (i === 0
        ? activate(id, by)
        : by.call('POST', `/data/${LINE}`, { bill: id, item: room.idOf('TOP'), quantity: 1 })));
      expect(activated, `round ${round}`).toMatchObject({ ok: true });
      const lines = await room.rows(LINE, { bill: id });
      expect(lines).toHaveLength(1 + saved.filter(({ ok }) => ok).length);
      for (const { base_quantity } of lines) expect(Number(base_quantity), `round ${round}`).toBe(1);
      for (const answer of saved) if (!answer.ok) expect([answer.status, answer.message]).toEqual([409, expect.stringContaining('has just been activated')]);
    }
  });

  // *Order of writes* accepts that they close a circle. What counts is that nobody waits for the other, and that whatever follows bills comes to an end.
  it('two bills that make each other are activated at once, and the next Activate ends with an answer', async () => {
    for (let round = 1; round <= 5; round++) {
      const [one, two, outside] = [await newItem(`ONE-${round}`), await newItem(`TWO-${round}`), await newItem(`OUTSIDE-${round}`)];
      const drafts = [await room.draftBill({ item: one, lines: [{ item: two, quantity: 1 }] }), await room.draftBill({ item: two, lines: [{ item: one, quantity: 1 }] })];
      const answers = await allAtOnce(people.slice(0, 2), (by, i) => activate(drafts[i].id, by));
      const ends = outcomes(answers);
      expect([{ ok: 2 }, { ok: 1, BILL_NOT_ACTIVATED: 1 }], `round ${round}`).toContainEqual(ends);
      const { id } = await room.draftBill({ item: outside, lines: [{ item: one, quantity: 1 }] });
      expect(await activate(id, people[0]), `round ${round}`).toMatchObject({ ok: true });
    }
  });

  it('two people activate the same drafts from the list, ticked the other way round', async () => {
    const items = [await newItem('LIST-A'), await newItem('LIST-B'), await newItem('LIST-C')];
    const mine = await Promise.all([0, 1].map(() => Promise.all(items.map(async (item) => (await room.draftBill({ item, lines: [{ item: 'LEG', quantity: 1 }] })).id))));
    const answers = await allAtOnce(people.slice(0, 2), (by, i) => room.pressTicked(BILL, 'erp_activate_bill', i ? [...mine[i]].reverse() : mine[i], by));
    expect(outcomes(answers)).toEqual({ ok: 2 });
    for (const item of items) expect((await versionsOf(item)).map(([, status]) => status).sort()).toEqual(['active', 'retired']);
  });

  it('more than one press has time for: it stops before the limit, and says which are active and how many are left', async () => {
    const items = [await newItem('SLOW-A'), await newItem('SLOW-B'), await newItem('SLOW-C'), await newItem('SLOW-D')];
    const drafts: string[] = [];
    for (const item of items) drafts.push((await room.draftBill({ item, lines: [{ item: 'LEG', quantity: 1 }] })).id);
    // Each takes as long as a large bill on a busy server.
    await room.app.database.query(`create function slow() returns trigger language plpgsql as $$ begin perform pg_sleep(8); return new; end $$`);
    await room.app.database.query(`create trigger slow before update on ${BILL} for each row when (new.status = 'active' and old.status = 'draft') execute function slow()`);
    try {
      const answer = await room.pressTicked(BILL, 'erp_activate_bill', drafts, people[0]);
      expect(answer).toMatchObject({
        ok: false, code: 'BILL_NOT_ACTIVATED',
        message: 'Activated (2): SLOW-A · 1, SLOW-B · 1. The other 2 are as they were, because one press has time for no more. Press Activate again for them.',
      });
      expect(await room.pressTicked(BILL, 'erp_activate_bill', drafts, people[0])).toMatchObject({ ok: true, data: { bills: 'SLOW-C · 1, SLOW-D · 1' } });
    } finally {
      await room.app.database.query(`drop trigger slow on ${BILL}; drop function slow()`);
    }
  });

  it('a bill of 200 materials is activated within 5 seconds, and so is its next version', async () => {
    const product = await newItem('BIG');
    const materials = await Promise.all(Array.from({ length: 200 }, (_, i) => newItem(`PART-${String(i + 1).padStart(3, '0')}`)));
    const { id } = await room.create('production', BILL, { item: room.idOf(product) });
    const lines = materials.map((item) => ({ object: LINE, action: 'create', data: { bill: id, item: room.idOf(item), quantity: 2 } }));
    for (const some of [lines.slice(0, 100), lines.slice(100)]) expect(await room.call('production', 'POST', '/batch', { operations: some, atomic: true })).toMatchObject({ ok: true });
    // Half of them are made as well, each of the next ten, so that there is something to follow.
    for (let i = 0; i < 100; i += 10) {
      const below = await room.draftBill({ item: materials[i], lines: materials.slice(i + 1, i + 11).map((item) => ({ item, quantity: 1 })) });
      expect(await activate(below.id, people[0])).toMatchObject({ ok: true });
    }
    const took = async (press: () => Promise<{ ok: boolean }>) => {
      const start = performance.now();
      expect(await press()).toMatchObject({ ok: true });
      return performance.now() - start;
    };
    const times = [await took(() => activate(id, people[0])), await took(() => room.press(BILL, 'erp_new_bill_version', id, people[0]))];
    for (const time of times) expect(time).toBeLessThan(onThisMachine(5_000));
    expect((await room.rows(LINE, { bill: id })).filter(({ base_quantity }) => Number(base_quantity) === 2)).toHaveLength(200);
  }, 240_000); // Most of it goes by while they are entered, more than a minute on a busy machine.
});
