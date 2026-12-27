import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import type { Answer, User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { ledgerDifferences } from '../kit/ledger';
import { runStockroom } from '../movements/stockroom';
import { countroom } from '../counts/countroom';
import { reversing } from '../reverse/reversing';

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

  /**
   * Runs `story` while someone else holds the balance row of an item, or a count, and lets go of the row after it. The story can wait until so many
   * sessions wait for a lock. What it starts and does not await goes on afterwards.
   */
  const whileHeld = async <T>(held: string | { count: string }, story: (waiting: (sessions: number) => Promise<void>) => Promise<T>) => {
    const waiting = async (sessions: number) =>
      expect.poll(async () => {
        const waits = await room.app.database.query("select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'");
        return waits.length;
      }, { timeout: 10_000 }).toBe(sessions);
    const holder = new Client({ connectionString: room.app.database.url });
    await holder.connect();
    try {
      await holder.query('begin');
      if (typeof held === 'string') await holder.query('select 1 from erp_stock_balance where item = $1 for update', [room.idOf(held)]);
      else await holder.query('select 1 from erp_stock_count where id = $1 for update', [held.count]);
      const told = await story(waiting);
      await holder.query('commit');
      return told;
    } finally {
      await holder.end();
    }
  };
  /** Lets both begin while the row is held, the second once the first waits, so that the first writes first. */
  const oneAfterTheOther = async (held: string | { count: string }, first: () => Promise<Answer>, second: () => Promise<Answer>) => {
    const answers = await whileHeld(held, async (waiting) => {
      const begun = [first()];
      await waiting(1);
      begun.push(second());
      await waiting(2);
      return begun;
    });
    return Promise.all(answers);
  };

  // The count has already seen that nothing moved since the counting, so only its second look, once the row is its own, finds the scrap.
  it('goods written off after the count has read the ledger are to be counted again', async () => {
    const desk = await newDesk(100);
    const count = await counted({ [desk]: 97 });
    const scrap = await room.draft({ type: 'issue', reason: 'scrap', from: 'MAIN', lines: [{ item: desk, quantity: 3 }] });
    const [scrapped, posted] = await oneAfterTheOther(desk, () => room.post(scrap.id, 'manager'), () => room.postCount(count));
    expect(scrapped).toMatchObject({ ok: true });
    expect(posted).toMatchObject({ code: 'COUNT_AGAIN' });
    expect(await inMain(desk)).toBe(97);
  });

  // Rules 22 and 22a. Either the count sees the other one and is refused, or the other one sees the count and marks the goods. The count
  // finds no difference, so on hand stays the same and only the last counting on the balance tells the second that it has come too late.
  describe.each(['a late issue', 'a reversal'])('%s and a count at the same moment', (which) => {
    const story = async () => {
      const desk = await newDesk();
      await room.receive('MAIN', [{ item: desk, quantity: 100 }], { date: day(-5) });
      const receipt = await room.receive('MAIN', [{ item: desk, quantity: 10 }]);
      const issue = await room.draft({ type: 'issue', from: 'MAIN', date: day(-1), lines: [{ item: desk, quantity: 10 }] });
      const count = await room.startCount();
      await room.add(count.id, desk, 110);
      return {
        desk, count,
        moves: () => (which === 'a reversal' ? reversing(room).reverse(receipt.id) : room.post(issue.id)),
        posts: () => room.postCount(count.id),
      };
    };
    const check = async ({ desk, count }: Awaited<ReturnType<typeof story>>, moved: Answer, posted: Answer) => {
      expect(moved).toMatchObject({ ok: true });
      expect(await inMain(desk)).toBe(100);
      const marked = (await room.toCountAgain())[`${desk} MAIN`];
      if (posted.ok) {
        expect(moved.data).toMatchObject({ outcome: 'count_again', count_again: `${desk} @ MAIN (${count.number})` });
        expect(marked).toBe(count.number);
      } else {
        expect(posted.code).toBe('COUNT_AGAIN');
        expect([moved.data?.outcome, marked]).toEqual([undefined, undefined]);
      }
      return posted.ok;
    };

    it('with the count first', async () => {
      const told = await story();
      const [posted, moved] = await oneAfterTheOther(told.desk, told.posts, told.moves);
      expect(await check(told, moved, posted)).toBe(true);
    });
    it('with the count second', async () => {
      const told = await story();
      const [moved, posted] = await oneAfterTheOther(told.desk, told.moves, told.posts);
      expect(await check(told, moved, posted)).toBe(false);
    });
    it('with chance deciding', async () => {
      for (let round = 0; round < 15; round++) {
        const told = await story();
        const [moved, posted] = await Promise.all([told.moves(), told.posts()]);
        await check(told, moved, posted);
      }
    });
  });

  it('Work Out Differences beside other postings has each of them on both sides or on neither', async () => {
    const desk = await newDesk(100);
    const count = await counted({ [desk]: 97 });
    const others = managers.slice(1);
    const drafts = await Promise.all(others.map(() => room.draft({ type: 'issue', from: 'MAIN', lines: [{ item: desk, quantity: 1 }] })));
    const [worked, issued] = await Promise.all([room.workOut(count), allAtOnce(others, (manager, i) => room.post(drafts[i].id, manager))]);
    expect(outcomes([worked, ...issued])).toEqual({ ok: managers.length });
    expect(await room.differences(count)).toEqual({ [desk]: [100, -3] });
  });

  // The change has read the line before the number was there, and waits for the count.
  it('a line changed beside Work Out Differences has the number and the difference that belong to it', async () => {
    const other = await newDesk(7);
    const changes = [
      [{ item: room.idOf(other) }, [null, null]],
      [{ counted_quantity: null }, [null, null]],
      [{ counted_quantity: 98 }, [100, -2]],
    ] as const;
    for (const [change, numbers] of changes) {
      const desk = await newDesk(100);
      const count = await counted({ [desk]: 97 });
      const { id: line } = await room.lineOf(count, desk);
      const [worked, changed] = await oneAfterTheOther(desk, () => room.workOut(count), () => room.editLine(line, change));
      expect([worked, changed]).toMatchObject([{ ok: true }, { ok: true }]);
      const [now] = await room.linesOf(count);
      expect([now.system_quantity, now.difference].map((value) => (value == null ? null : Number(value)))).toEqual(numbers);
      expect(now.item).toBe('item' in change ? change.item : room.idOf(desk));
    }
  });

  // Both have read the line before either is saved. The formulas are the difference and the key that keeps an item and batch on a count once.
  it('of two changes of one line at once, the second does not put back what the formulas made of the line before the first', async () => {
    const both = (count: string, line: string, first: Record<string, unknown>, second: Record<string, unknown>) =>
      oneAfterTheOther({ count }, () => room.editLine(line, first, managers[0]), () => room.editLine(line, second, managers[1]));

    const desk = await newDesk(100);
    for (const second of [{ item: room.idOf(desk) }, { batch: null }]) {
      const count = await counted({ [desk]: 97 });
      expect(await room.workOut(count)).toMatchObject({ ok: true });
      const { id: line } = await room.lineOf(count, desk);
      expect(outcomes(await both(count, line, { counted_quantity: 98 }, second))).toEqual({ ok: 2 });
      expect(await room.differences(count)).toEqual({ [desk]: [100, -2] });
      expect(Number((await room.lineOf(count, desk)).counted_quantity)).toBe(98);
    }

    for (const itemFirst of [true, false]) {
      const [one, other] = [await newDesk(100), await newDesk(7)];
      const count = await counted({ [one]: 97 });
      expect(await room.workOut(count)).toMatchObject({ ok: true });
      const { id: line } = await room.lineOf(count, one);
      const changes = [{ item: room.idOf(other) }, { counted_quantity: 98 }];
      const [first, second] = itemFirst ? changes : [...changes].reverse();
      expect(outcomes(await both(count, line, first, second))).toEqual({ ok: 2 });
      const [now] = await room.linesOf(count);
      expect([now.item, Number(now.counted_quantity), now.system_quantity, now.difference]).toEqual([room.idOf(other), 98, null, null]);
    }

    await room.batch('GLUE', 'RACE');
    const count = await counted({ GLUE: 1 });
    const [{ id: line }] = await room.linesOf(count);
    expect(outcomes(await both(count, line, { batch: room.idOf('RACE') }, { batch: null }))).toEqual({ ok: 2 });
    expect((await room.linesOf(count))[0]).toMatchObject({ batch: null, batch_key: '-' });
  });

  // Nobody can hold goods that have no balance yet. The other item of the count is held, between the two readings.
  it('a first receipt beside Work Out Differences is on both sides or on neither', async () => {
    const [desk, unknown] = [await newDesk(100), await newDesk()];
    const count = await counted({ [desk]: 97, [unknown]: 3 });
    const receipt = await room.draft({ type: 'receipt', to: 'MAIN', lines: [{ item: unknown, quantity: 5 }] });
    const [worked] = await whileHeld(desk, async (waiting) => {
      const begun = room.workOut(count);
      await waiting(1);
      expect(await room.post(receipt.id)).toMatchObject({ ok: true });
      return [begun];
    });
    expect(await worked).toMatchObject({ ok: true });
    expect(await room.differences(count)).toEqual({ [desk]: [100, -3], [unknown]: [0, 3] });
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

  describe('A line changed while its count is posted', () => {
    const story = async () => {
      const desk = await newDesk(10);
      const count = await counted({ [desk]: 8 });
      const { id: line } = await room.lineOf(count, desk);
      return { desk, count, posts: () => room.postCount(count), changes: () => room.editLine(line, { counted_quantity: 7 }) };
    };
    /** On hand and the line say the same, and it is what was counted last before the count was posted. */
    const check = async ({ desk, count }: Awaited<ReturnType<typeof story>>, quantity: number) =>
      expect([await inMain(desk), Number((await room.lineOf(count, desk)).counted_quantity)]).toEqual([quantity, quantity]);
    // The hook says the first, to a change that found a draft and waited for the count. The platform says the second, to one that finds the count posted (`closedStates`), before any hook runs.
    const waited = /^SC-\d+ has just been posted, so your change was not saved\.$/;
    const cameAfter = 'This Stock Count cannot be changed or deleted in its current status, and neither can its lines';

    it('first is posted as changed', async () => {
      const told = await story();
      expect(await oneAfterTheOther({ count: told.count }, told.changes, told.posts)).toMatchObject([{ ok: true }, { ok: true }]);
      await check(told, 7);
    });
    it('second is refused, and told that the count has just been posted', async () => {
      const told = await story();
      const [posted, changed] = await oneAfterTheOther({ count: told.count }, told.posts, told.changes);
      expect([posted, changed]).toMatchObject([{ ok: true }, { ok: false, message: expect.stringMatching(waited) }]);
      await check(told, 8);
    });
    it('after it was posted is refused for its status', async () => {
      const told = await story();
      expect(await told.posts()).toMatchObject({ ok: true });
      expect(await told.changes()).toMatchObject({ ok: false, message: cameAfter });
      await check(told, 8);
    });
    it('with chance deciding is one of the three', async () => {
      for (let round = 0; round < 15; round++) {
        const told = await story();
        const statusNow = async () => (await room.app.database.query<{ status: string }>(`select status from erp_stock_count where id = '${told.count}'`))[0].status;
        const [posted, [changed, status]] = await Promise.all([told.posts(), told.changes().then(async (answer) => [answer, await statusNow()] as const)]);
        expect(posted.ok).toBe(true);
        // The second sentence is right only if the count was posted by then.
        if (!changed.ok && changed.message === cameAfter) expect(status).toBe('posted');
        else if (!changed.ok) expect(changed.message).toMatch(waited);
        await check(told, changed.ok ? 7 : 8);
      }
    });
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
