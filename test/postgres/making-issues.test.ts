import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UNITS } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { ledgerDifferences } from '../kit/ledger';
import { day, issueRoom } from '../making/issues/issues';
import { runWorkshop } from '../making/workshop';

const TABLES = {
  balance: { object: 'erp_stock_balance', quantity: 'on_hand' },
  ledger: { object: 'erp_stock_ledger', quantity: 'quantity' },
  keys: [['item', 'item'], ['warehouse', 'warehouse'], ['batch', 'batch']] as [string, string][],
};
/** How many answers of the buttons ended how. */
const outcomes = (answers: { code?: string }[]) => {
  const count: Record<string, number> = {};
  for (const { code = 'ok' } of answers) count[code] = (count[code] ?? 0) + 1;
  return count;
};

const open = async () => {
  const room = await runWorkshop();
  return { ...room, ...issueRoom(room) };
};
// Rules 8, 110, 112, 113 and 120 with many people at once.
describe('Issues and returns with several people at once', () => {
  let shop: Awaited<ReturnType<typeof open>>;
  let clerks: User[];
  let managers: User[];
  beforeAll(async () => {
    shop = await open();
    clerks = await shop.app.users(40, 'erp_stock_clerk');
    managers = await shop.app.users(2, 'erp_stock_manager');
  });
  afterAll(async () => {
    // After everything below, on hand is the sum of the ledger, and every order says what its documents say.
    if (shop) {
      // The database broke no deadlock, also none that was tried again.
      expect(shop.app.serverLog()).not.toMatch(/deadlock/i);
      expect(await ledgerDifferences(shop.app.database, TABLES)).toEqual([]);
      await shop.workAddsUp();
    }
    await shop?.close();
  });

  let made = 0;
  /** Items of their own for each story, so that it starts with empty stock. */
  const items = (...inMain: number[]) => Promise.all(inMain.map(async (quantity) => {
    const code = `PART-${++made}`;
    shop.know(code, (await shop.create('masterData', 'erp_item', { code, name: code, base_unit: UNITS.piece, decimals: 0 })).id);
    await shop.receive('MAIN', [{ item: code, quantity }]);
    return code;
  }));
  /** A released order for 10 DESK that wants so much of each item for a desk, by hand. */
  const order = async (wants: [item: string, each: number][]) => {
    const { id } = await shop.draftWorkOrder({ product: 'DESK', quantity: 10, bill: null });
    for (const [item, base_quantity] of wants) await shop.create('production', 'erp_work_order_material', { work_order: id, item: shop.idOf(item), base_quantity, how_taken: 'by_hand' });
    expect(await shop.press('erp_work_order', 'erp_release_work_order', id, 'production')).toMatchObject({ ok: true });
    return id;
  };
  const inMain = async (item: string) => (await shop.onHand())[`${item} MAIN`] ?? 0;

  it('forty people issue for one order, and nothing is oversold', async () => {
    const [part] = await items(50);
    const id = await order([[part, 5]]);
    const drafts = await Promise.all(clerks.map((clerk) => shop.draftIssue(id, { lines: [{ item: part, quantity: 3 }] }, clerk)));
    expect(outcomes(await Promise.all(clerks.map((clerk, i) => shop.post(drafts[i], clerk))))).toEqual({ ok: 16, NOT_ENOUGH_STOCK: 24 });
    expect(await inMain(part)).toBe(2);
    expect(await shop.numbersAt(id, 1, 'issued', 'still_needed')).toEqual([48, 2]);
  });

  it('forty people issue for two orders in opposite order, and nobody blocks another', async () => {
    const [one, two] = await items(1000, 1000);
    const orders = [await order([[one, 10], [two, 10]]), await order([[two, 10], [one, 10]])];
    const drafts = await Promise.all(clerks.map((clerk, i) => shop.draftIssue(orders[i % 2], { lines: (i % 2 ? [two, one] : [one, two]).map((item) => ({ item, quantity: 1 })) }, clerk)));
    expect(outcomes(await Promise.all(clerks.map((clerk, i) => shop.post(drafts[i], clerk))))).toEqual({ ok: 40 });
    expect([await inMain(one), await inMain(two)]).toEqual([960, 960]);
    for (const id of orders) expect([await shop.numbersAt(id, 1, 'issued'), await shop.numbersAt(id, 2, 'issued')]).toEqual([[20], [20]]);
  });

  it('EX-04-20 people press Issue at once, and one draft is made', async () => {
    for (let round = 0; round < 5; round++) {
      const [part] = await items(100);
      const id = await order([[part, 5]]);
      const answers = await Promise.all(clerks.slice(0, 5).map((clerk) => shop.issueMaterials(id, clerk)));
      expect(outcomes(answers), `round ${round}`).toEqual({ ok: 1, NOTHING_TO_ISSUE: 4 });
      const drafts = await shop.drafts(id);
      expect(await Promise.all(drafts.map((draft) => shop.linesOf(draft.id))), `round ${round}`).toEqual([[[1, part, null, 50]]]);
      for (const { code, message } of answers) if (code) expect(message).toContain(drafts[0].issue_number);
    }
  });

  it('something nobody planned, issued by many at once, is one material', async () => {
    const [part, other] = await items(100, 100);
    const id = await order([[other, 1]]);
    const drafts = await Promise.all(clerks.slice(0, 20).map((clerk) => shop.draftIssue(id, { lines: [{ item: part, quantity: 2 }] }, clerk)));
    expect(outcomes(await Promise.all(drafts.map((draft, i) => shop.post(draft, clerks[i]))))).toEqual({ ok: 20 });
    expect((await shop.rows('erp_work_order_material', { work_order: id })).map((line) => [Number(line.line_number), Number(line.issued_quantity)]).sort()).toEqual([[1, 0], [2, 40]]);
  });

  it('EX-04-47 a return and the reversal of its issue at once: exactly one of them', async () => {
    for (let round = 0; round < 5; round++) {
      const [part] = await items(10);
      const id = await order([[part, 1]]);
      const issue = await shop.issued(id, [{ item: part, quantity: 5 }], {}, clerks[0]);
      const back = await shop.draftIssue(id, { kind: 'return', lines: [{ item: part, quantity: 2 }] }, clerks[0]);
      const answers = await Promise.all([shop.post(back, clerks[0]), shop.reverse(issue, managers[0])]);
      expect(outcomes(answers), `round ${round}`).toEqual({ ok: 1, LESS_USED_THAN_ZERO: 1 });
      expect(await inMain(part)).toBe(answers[0].code ? 10 : 7);
    }
  });

  it('rule 113: two returns of the same goods at once: no more comes back than was used', async () => {
    for (let round = 0; round < 5; round++) {
      const [part] = await items(10);
      const id = await order([[part, 1]]);
      await shop.issued(id, [{ item: part, quantity: 5 }], {}, clerks[0]);
      const backs = await Promise.all(clerks.slice(0, 2).map((clerk) => shop.draftIssue(id, { kind: 'return', lines: [{ item: part, quantity: 3 }] }, clerk)));
      expect(outcomes(await Promise.all(backs.map((back, i) => shop.post(back, clerks[i])))), `round ${round}`).toEqual({ ok: 1, LESS_USED_THAN_ZERO: 1 });
      expect(await inMain(part)).toBe(8);
    }
  });

  /** An order for which 5 of a part left five days ago and 15 yesterday. */
  const leftOnTwoDays = async () => {
    const [part] = await items(1);
    await shop.receive('MAIN', [{ item: part, quantity: 100 }], { date: day(-9) });
    const id = await order([[part, 1]]);
    const first = await shop.issued(id, [{ item: part, quantity: 5 }], { date: day(-5) }, clerks[0]);
    await shop.issued(id, [{ item: part, quantity: 15 }], { date: day(-1) }, clerks[0]);
    return { part, id, first };
  };

  it('rule 113: a return dated between two issues beside the reversal of the first: exactly one of them', async () => {
    for (let round = 0; round < 8; round++) {
      const { part, id, first } = await leftOnTwoDays();
      const back = await shop.draftIssue(id, { kind: 'return', date: day(-3), lines: [{ item: part, quantity: 3 }] }, clerks[0]);
      const presses = [() => shop.post(back, clerks[0]), () => shop.reverse(first, managers[0])];
      // Now one is asked first and now the other. The total would let both through: 20 less 5 less 3.
      const answers = await Promise.all((round % 2 ? presses.reverse() : presses).map((press) => press()));
      expect(outcomes(answers), `round ${round}`).toEqual({ ok: 1, CAME_BACK_TOO_EARLY: 1 });
    }
  });

  it('rule 113: six returns dated between two issues at once: no more than had left by that day', async () => {
    for (let round = 0; round < 5; round++) {
      const { part, id } = await leftOnTwoDays();
      const backs = await Promise.all(clerks.slice(0, 6).map((clerk) => shop.draftIssue(id, { kind: 'return', date: day(-3), lines: [{ item: part, quantity: 3 }] }, clerk)));
      // 5 had left by then, so one return of 3. The total would let all six through.
      expect(outcomes(await Promise.all(backs.map((back, i) => shop.post(back, clerks[i])))), `round ${round}`).toEqual({ ok: 1, CAME_BACK_TOO_EARLY: 5 });
      expect(await inMain(part)).toBe(101 - 20 + 3);
    }
  });

  it('rule 107: Finish beside Post: the issue is posted first, or it is refused', async () => {
    for (let round = 0; round < 8; round++) {
      const [part] = await items(10);
      const id = await order([[part, 1]]);
      const draft = await shop.draftIssue(id, { lines: [{ item: part, quantity: 5 }] }, clerks[0]);
      const finish = () => shop.press('erp_work_order', 'erp_finish_work_order', id, 'production', { finish_anyway: true });
      const wait = (ms: number) => new Promise((done) => { setTimeout(done, ms); });
      // Now one is ahead and now the other.
      const [posted, finished] = await Promise.all([wait(round % 2 ? 60 : 0).then(() => shop.post(draft, clerks[0])), wait(round % 2 ? 0 : 60).then(finish)]);
      expect(finished, `round ${round}: ${finished.message}`).toMatchObject({ ok: true });
      if (posted.code) expect(posted, `round ${round}`).toMatchObject({ code: 'WORK_ORDER_NOT_RELEASED' });
      expect([await inMain(part), ...(await shop.numbersAt(id, 1, 'issued'))]).toEqual(posted.code ? [10, 0] : [5, 5]);
      expect((await shop.rows('erp_work_order', { id }))[0].status).toBe('finished');
    }
  });

  it('one draft posted by two people is posted once', async () => {
    for (let round = 0; round < 5; round++) {
      const [part] = await items(10);
      const draft = await shop.draftIssue(await order([[part, 1]]), { lines: [{ item: part, quantity: 5 }] }, clerks[0]);
      expect(outcomes(await Promise.all(clerks.slice(0, 2).map((clerk) => shop.post(draft, clerk)))), `round ${round}`).toEqual({ ok: 1, ALREADY_POSTED: 1 });
      expect(await inMain(part)).toBe(5);
    }
  });
});
