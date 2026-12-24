import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { ledgerDifferences } from '../kit/ledger';
import { runStockroom } from '../movements/stockroom';
import { countroom } from '../counts/countroom';

describe('Counting with several people at once', () => {
  let room: Awaited<ReturnType<typeof open>>;
  let managers: User[];
  const open = async () => {
    const stockroom = await runStockroom();
    return { ...countroom(stockroom), app: stockroom.app, close: stockroom.close };
  };
  beforeAll(async () => {
    room = await open();
    managers = await room.app.users(20, 'erp_stock_manager');
  });
  afterAll(async () => {
    // One balance row for each item, warehouse and batch, equal to the sum of its ledger rows, after everything below.
    if (room)
      expect(
        await ledgerDifferences(room.app.database, {
          balance: { object: 'erp_stock_balance', quantity: 'on_hand' },
          ledger: { object: 'erp_stock_ledger', quantity: 'quantity' },
          keys: [['item', 'item'], ['warehouse', 'warehouse'], ['batch', 'batch']],
        }),
      ).toEqual([]);
    await room?.close();
  });

  /** An item of its own for each story, so that it starts with empty stock. */
  let items = 0;
  const newDesk = async (inMain = 0) => {
    const code = `DESK-${++items}`;
    room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: 'H87', decimals: 0 })).id);
    if (inMain) await room.receive('MAIN', [{ item: code, quantity: inMain }]);
    return code;
  };
  const counted = async (quantities: Record<string, number>) => {
    const { id } = await room.startCount();
    for (const [item, quantity] of Object.entries(quantities)) await room.add(id, item, quantity);
    return id;
  };
  const inMain = async (item: string) => (await room.onHand())[`${item} MAIN`] ?? 0;
  const together = (counts: string[]) => allAtOnce(managers.slice(0, counts.length), (manager, i) => room.postCount(counts[i], manager));

  it('EX-01-39 Two counts posted at once', async () => {
    for (let round = 0; round < 15; round++) {
      const desk = await newDesk(100);
      const counts = [await counted({ [desk]: 97 }), await counted({ [desk]: 97 })];
      const answers = await together(counts);
      expect(outcomes(answers)).toEqual({ ok: 1, COUNT_AGAIN: 1 });
      expect(answers.find(({ ok }) => !ok)!.message).toContain(`: ${desk}.`);
      expect(await inMain(desk)).toBe(97);
    }
  });

  // Each finds another item right and corrects the other one. Posted one after the other, in either order, the second is refused.
  it('two counts that contradict each other in two items are not both posted', async () => {
    for (let round = 0; round < 15; round++) {
      const [a, b] = [await newDesk(100), await newDesk(100)];
      const counts = [await counted({ [a]: 100, [b]: 97 }), await counted({ [a]: 97, [b]: 100 })];
      const answers = await together(counts);
      expect(outcomes(answers)).toEqual({ ok: 1, COUNT_AGAIN: 1 });
      expect([await inMain(a), await inMain(b)]).toEqual(answers[0].ok ? [100, 97] : [97, 100]);
    }
  });

  it('goods the system did not know, found by two counts at once, come in once', async () => {
    for (let round = 0; round < 15; round++) {
      const desk = await newDesk();
      const answers = await together([await counted({ [desk]: 5 }), await counted({ [desk]: 5 })]);
      expect(outcomes(answers)).toEqual({ ok: 1, COUNT_AGAIN: 1 });
      expect(await inMain(desk)).toBe(5);
    }
  });

  // The scrap and then the count wait for the same balance row. The count has already seen that nothing moved since the counting, so only
  // its second look, once the row is its own, finds the scrap.
  it('goods written off after the count has read the ledger are to be counted again', async () => {
    const desk = await newDesk(100);
    const count = await counted({ [desk]: 97 });
    const scrap = await room.draft({ type: 'issue', reason: 'scrap', from: 'MAIN', lines: [{ item: desk, quantity: 3 }] });
    const waiting = async (sessions: number) =>
      expect.poll(async () => {
        const waits = await room.app.database.query("select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'");
        return waits.length;
      }, { timeout: 10_000 }).toBe(sessions);
    const holder = new Client({ connectionString: room.app.database.url });
    await holder.connect();
    try {
      await holder.query('begin');
      await holder.query('select 1 from erp_stock_balance where item = $1 for update', [room.idOf(desk)]);
      const scrapped = room.post(scrap.id, 'manager');
      await waiting(1);
      const posted = room.postCount(count);
      await waiting(2);
      await holder.query('commit');
      expect(await scrapped).toMatchObject({ ok: true });
      expect(await posted).toMatchObject({ code: 'COUNT_AGAIN' });
    } finally {
      await holder.end();
    }
    expect(await inMain(desk)).toBe(97);
  });

  it('one count posted by two people is posted once', async () => {
    for (let round = 0; round < 15; round++) {
      const desk = await newDesk(10);
      const count = await counted({ [desk]: 8 });
      expect(outcomes(await together([count, count]))).toEqual({ ok: 1, ALREADY_POSTED: 1 });
      expect(await inMain(desk)).toBe(8);
    }
  });

  it('goods that go out while their count is posted change nothing about the difference', async () => {
    for (let round = 0; round < 3; round++) {
      const desks = [await newDesk(100), await newDesk(100)];
      const count = await counted({ [desks[0]]: 97, [desks[1]]: 104 });
      const others = managers.slice(1);
      const drafts = await Promise.all(others.map((_, i) => room.draft({
        type: 'issue', from: 'MAIN', lines: (i % 2 ? desks : [...desks].reverse()).map((item) => ({ item, quantity: 1 })),
      })));
      const [posted, issued] = await Promise.all([room.postCount(count), allAtOnce(others, (manager, i) => room.post(drafts[i].id, manager))]);
      expect(outcomes([posted, ...issued])).toEqual({ ok: managers.length });
      expect(await room.corrections(count)).toEqual({ [desks[0]]: -3, [desks[1]]: 4 });
      expect([await inMain(desks[0]), await inMain(desks[1])]).toEqual([97 - others.length, 104 - others.length]);
    }
  });

  it('a line changed while its count is posted is posted as changed, or the change is refused', async () => {
    for (let round = 0; round < 15; round++) {
      const desk = await newDesk(10);
      const count = await counted({ [desk]: 8 });
      const { id: line } = await room.lineOf(count, desk);
      const [posted, changed] = await Promise.all([room.postCount(count), room.editLine(line, { counted_quantity: 7 })]);
      expect(posted.ok).toBe(true);
      if (!changed.ok) expect(changed.message).toMatch(/^SC-\d+ has just been posted, so your change was not saved\.$/);
      expect(await inMain(desk)).toBe(changed.ok ? 7 : 8);
      expect(Number((await room.lineOf(count, desk)).counted_quantity)).toBe(changed.ok ? 7 : 8);
    }
  });

  it('the same item added to a count by several people is there once, and all lines have a number of their own', async () => {
    const [desk, ...others] = await Promise.all(Array.from({ length: 6 }, () => newDesk()));
    const { id } = await room.startCount();
    const wanted = [desk, desk, desk, ...others];
    const answers = await allAtOnce(managers.slice(0, wanted.length), (manager, i) => room.addLine(id, { item: room.idOf(wanted[i]), counted_quantity: 1 }, manager));
    expect(answers.filter(({ ok }) => ok)).toHaveLength(6);
    const lines = await room.linesOf(id);
    expect(lines.map((line) => Number(line.line_number)).sort()).toEqual([1, 2, 3, 4, 5, 6]);
    expect(new Set(lines.map((line) => line.item)).size).toBe(6);
  });

  it('two people save many lines of one count at once: the second waits for the first', async () => {
    const goods = await Promise.all(Array.from({ length: 160 }, () => newDesk()));
    const { id } = await room.startCount();
    const operations = goods.map((item) => ({ object: 'erp_stock_count_line', action: 'create', data: { stocktake: id, item: room.idOf(item), counted_quantity: 1 } }));
    const answers = await allAtOnce(managers.slice(0, 2), (manager, i) =>
      room.call(manager, 'POST', '/batch', { operations: operations.slice(i * 80, (i + 1) * 80), atomic: true }));
    expect(outcomes(answers)).toEqual({ ok: 2 });
    const numbers = (await room.linesOf(id)).map((line) => Number(line.line_number));
    expect(numbers.sort((a, b) => a - b)).toEqual(goods.map((_, i) => i + 1));
  });

  it('counts of one warehouse that are loaded at once share what is there', async () => {
    const goods = await Promise.all(Array.from({ length: 5 }, () => newDesk()));
    await room.receive('SHOP', goods.map((item) => ({ item, quantity: 1 })));
    for (let round = 0; round < 5; round++) {
      const counts = await Promise.all(Array.from({ length: 4 }, () => room.startCount('SHOP')));
      const answers = await allAtOnce(managers.slice(0, 4), (manager, i) => room.load(counts[i].id, manager));
      expect(outcomes(answers)).toEqual({ ok: 1, NOTHING_TO_LOAD: 3 });
      const lines = (await Promise.all(counts.map(({ id }) => room.linesOf(id)))).flat();
      expect(lines.map((line) => room.codeOf(line.item)).sort()).toEqual([...goods].sort());
      for (const { id } of counts) expect(await room.call('manager', 'DELETE', `/data/erp_stock_count/${id}`)).toMatchObject({ ok: true });
    }
  });
});
