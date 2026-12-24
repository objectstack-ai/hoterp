import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fillingIn } from '../batches/filling-in';
import type { Answer, User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { runStockroom } from '../movements/stockroom';

const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));

// Rule 17 beside rule 8: a movement that is filled in while someone else posts it, changes it or fills it in too.
describe('Filling in batches with several people at once', () => {
  let room: Awaited<ReturnType<typeof runStockroom>>;
  let clerks: User[];
  let filling: ReturnType<typeof fillingIn>;
  beforeAll(async () => {
    room = await runStockroom();
    filling = fillingIn(room);
    clerks = await room.app.users(20, 'erp_stock_clerk');
    await room.batch('GLUE', 'L1', '2099-01-01');
    await room.batch('GLUE', 'L2', '2099-01-02');
    await room.receive('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 5000 }, { item: 'GLUE', batch: 'L2', quantity: 5000 }]);
  });
  afterAll(() => room?.close());

  const draft = (...quantities: number[]) =>
    room.draft({ type: 'issue', from: 'MAIN', lines: quantities.map((quantity) => ({ item: 'GLUE', quantity })) });
  /** The lines as they are, each with a number of its own. */
  const linesOf = async (movement: string) => {
    const lines = await filling.linesOf(movement);
    expect(new Set(lines.map(([number]) => number)).size).toBe(lines.length);
    return lines;
  };

  it('one draft filled in by many is filled in once', async () => {
    const { id } = await draft(6000, 1000);
    expect(outcomes(await allAtOnce(clerks, (clerk) => filling.fill(id, clerk)))).toEqual({ ok: 20 });
    expect(await linesOf(id)).toEqual([[1, 'L1', 5000, 'KGM'], [2, 'L2', 1000, 'KGM'], [3, 'L2', 1000, 'KGM']]);
  });

  /** Fills in 30 drafts, two at a time, each beside what someone else does to it a few milliseconds earlier or later. */
  const beside = async (other: (id: string, line: string) => Promise<Answer>, check: (id: string, filled: Answer, others: Answer) => Promise<void>) => {
    let next = 0;
    const worker = async () => {
      for (let round = next++; round < 30; round = next++) {
        const { id, lines } = await draft(2, 3);
        const [filled, others] = await Promise.all([
          later(Math.max(0, 10 - round) * 5).then(() => filling.fill(id, clerks[0])),
          later(Math.max(0, round - 10) * 5).then(() => other(id, lines[1])),
        ]);
        await check(id, filled, others);
      }
    };
    await Promise.all([worker(), worker()]);
  };

  it('a draft that is posted is posted as it was filled in, or refused and filled in', async () => {
    const ends: string[] = [];
    await beside((id) => room.post(id, clerks[1]), async (id, filled, posted) => {
      ends.push(posted.ok ? 'posted' : posted.code!);
      expect(filled.ok).toBe(true); // without batches it cannot have been posted before
      const lines = await linesOf(id);
      expect(lines.map(([, , quantity]) => quantity)).toEqual([2, 3]);
      const ledger = (await room.rows('erp_stock_ledger', { source_record: id })).map((row) => [Number(row.source_line_number), room.codeOf(row.batch), -Number(row.quantity), row.unit]);
      expect(ledger.sort()).toEqual(posted.ok ? lines : []);
    });
    expect([...new Set(ends)].sort()).toEqual(['BATCH_MISSING', 'posted']);
  });

  it('a line that is changed is filled in as changed, or its change comes after', async () => {
    await beside((_, line) => room.editLine(line, { quantity: 7 }, clerks[1]), async (id, filled, edited) => {
      expect([filled.ok, edited.ok]).toEqual([true, true]);
      expect((await linesOf(id)).map(([number, batch, quantity]) => [number, batch !== null, quantity])).toEqual([[1, true, 2], [2, true, 7]]);
      const lines = await room.rows('erp_stock_movement_line', { stock_movement: id });
      expect(lines.map((line) => Number(line.base_quantity)).sort()).toEqual([2, 7]);
    });
  });

  it('a line that is added gets a number of its own, and one that is deleted stays deleted', async () => {
    await beside((id) => room.addLine(id, { item: 'DESK', quantity: 1 }, clerks[1]), async (id, ...answers) => {
      expect(answers.every(({ ok }) => ok)).toBe(true);
      expect((await linesOf(id)).map(([number, , quantity]) => [number, quantity])).toEqual([[1, 2], [2, 3], [3, 1]]);
    });
    await beside((_, line) => clerks[1].call('DELETE', `/data/erp_stock_movement_line/${line}`), async (id, ...answers) => {
      expect(answers.every(({ ok }) => ok)).toBe(true);
      expect((await linesOf(id)).map(([number, , quantity]) => [number, quantity])).toEqual([[1, 2]]);
    });
  });

  // The lock row of an item comes with the first goods of a batch. Stock of an installation that began with stage 1 has none until something goes out.
  describe('that came in before there were lock rows', () => {
    const lockRows = async () => (await room.rows('erp_stock_balance', { item: room.idOf('GLUE'), warehouse: room.idOf('MAIN') })).filter(({ batch }) => !batch);
    const asStage1LeftIt = async () => {
      for (const { id } of await lockRows()) await room.app.database.query(`delete from erp_stock_balance where id = '${id}'`);
      expect(await lockRows()).toEqual([]);
    };

    it('20 people take out the first goods at once, and nobody is refused', async () => {
      const drafts = await Promise.all(clerks.map(() => room.draft({ type: 'issue', from: 'MAIN', lines: [{ item: 'GLUE', batch: 'L2', quantity: 1 }] })));
      await asStage1LeftIt();
      expect(outcomes(await allAtOnce(clerks, (clerk, i) => room.post(drafts[i].id, clerk)))).toEqual({ ok: 20 });
      expect((await lockRows()).map(({ on_hand }) => Number(on_hand))).toEqual([0]);
    });

    it('batches filled in beside Post: it is posted, or refused in words for people', async () => {
      const ends = new Set<string>();
      for (let round = 0; round < 40; round++) {
        const drafts = await Promise.all([draft(1), draft(1)]);
        await asStage1LeftIt();
        const filled = drafts.map(({ id }, i) => filling.fill(id, clerks[i]));
        const posted = await Promise.all(drafts.map(({ id }, i) => later((round % 20) * 3).then(() => room.post(id, clerks[i + 2]))));
        await Promise.all(filled);
        for (const [i, answer] of posted.entries()) {
          ends.add(answer.ok ? 'posted' : answer.code!);
          // Both created the row in one instant, and one of them lost. The second press finds it.
          if (answer.code === 'STOCK_BUSY') expect(await room.post(drafts[i].id, clerks[i + 2])).toMatchObject({ ok: true });
        }
      }
      expect(['BATCH_MISSING', 'STOCK_BUSY', 'posted']).toEqual(expect.arrayContaining([...ends]));
      expect([...ends]).toContain('posted');
    });
  });
});
