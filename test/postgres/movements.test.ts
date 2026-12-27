import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import type { Answer, User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { ledgerDifferences } from '../kit/ledger';
import { runStockroom } from '../movements/stockroom';

const TABLES = {
  balance: { object: 'erp_stock_balance', quantity: 'on_hand' },
  ledger: { object: 'erp_stock_ledger', quantity: 'quantity' },
  keys: [['item', 'item'], ['warehouse', 'warehouse'], ['batch', 'batch']] as [string, string][],
};
const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));

describe('Receipts, issues and transfers with several people at once', () => {
  let room: Awaited<ReturnType<typeof runStockroom>>;
  let clerks: User[];
  beforeAll(async () => {
    room = await runStockroom();
    clerks = await room.app.users(40, 'erp_stock_clerk');
  });
  afterAll(async () => {
    // One balance row for each item, warehouse and batch, equal to the sum of its ledger rows, after everything below.
    if (room) expect(await ledgerDifferences(room.app.database, TABLES)).toEqual([]);
    await room?.close();
  });

  /** An item of its own for each story, so that it starts with empty stock. */
  let items = 0;
  const newDesk = async (inMain = 0, date?: string) => {
    const code = `DESK-${++items}`;
    room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: 'H87', decimals: 0 })).id);
    if (inMain) await room.receive('MAIN', [{ item: code, quantity: inMain }], date ? { date } : {});
    return code;
  };
  const inMain = async (item: string) => (await room.onHand())[`${item} MAIN`] ?? 0;
  const rowsOf = async (item: string) => (await room.ledger()).filter((row) => row.item === item).map(({ quantity }) => quantity);
  const issue = (item: string, quantity: number, date?: string) =>
    room.draft({ type: 'issue', from: 'MAIN', lines: [{ item, quantity }], ...(date ? { date } : {}) });

  it('EX-01-05 Forty people at once', async () => {
    const desk = await newDesk(50);
    const drafts = await Promise.all(clerks.map(() => issue(desk, 3)));
    const answers = await allAtOnce(clerks, (clerk, i) => room.post(drafts[i].id, clerk));
    expect(outcomes(answers)).toEqual({ ok: 16, NOT_ENOUGH_STOCK: 24 });
    expect(await inMain(desk)).toBe(2);
    const issued = (await rowsOf(desk)).slice(1);
    expect([issued.length, issued.reduce((sum, quantity) => sum + quantity, 0)]).toEqual([16, -48]);
  });

  it('EX-01-06 A new item received by many at once', async () => {
    const desk = await newDesk();
    const receivers = clerks.slice(0, 30);
    const drafts = await Promise.all(receivers.map(() => room.draft({ type: 'receipt', to: 'MAIN', lines: [{ item: desk, quantity: 1 }] })));
    expect(outcomes(await allAtOnce(receivers, (clerk, i) => room.post(drafts[i].id, clerk)))).toEqual({ ok: 30 });
    expect(await inMain(desk)).toBe(30);
    expect(await room.rows('erp_stock_balance', { item: room.idOf(desk) })).toHaveLength(1);
    expect(await rowsOf(desk)).toEqual(Array(30).fill(1));
  });

  it('EX-01-07 One draft posted by two people', async () => {
    for (let round = 0; round < 15; round++) {
      const desk = await newDesk();
      const receipt = await room.draft({ type: 'receipt', to: 'MAIN', lines: [{ item: desk, quantity: 5 }] });
      const answers = await allAtOnce(clerks.slice(0, 2), (clerk) => room.post(receipt.id, clerk));
      expect(outcomes(answers)).toEqual({ ok: 1, ALREADY_POSTED: 1 });
      expect(answers.find(({ ok }) => !ok)!.message).toBe(`${receipt.number} is already posted.`);
      expect([await inMain(desk), await rowsOf(desk)]).toEqual([5, [5]]);
    }
  });

  it('EX-01-40 Two issues dated back at once', async () => {
    for (let round = 0; round < 15; round++) {
      const desk = await newDesk(10, day(-10));
      await room.receive('MAIN', [{ item: desk, quantity: 8 }]);
      const drafts = [await issue(desk, 5, day(-4)), await issue(desk, 8, day(-6))];
      const answers = await allAtOnce(clerks.slice(0, 2), (clerk, i) => room.post(drafts[i].id, clerk));
      expect(outcomes(answers)).toEqual({ ok: 1, NOT_ENOUGH_STOCK_THEN: 1 });
      expect(await inMain(desk)).toBe(answers[0].ok ? 13 : 10);
    }
  });

  it('two documents that take the same goods in opposite order do not block each other', async () => {
    const pair = [await newDesk(100), await newDesk(100)];
    const drafts = await Promise.all(clerks.map((_, i) => room.draft({
      type: 'transfer', from: 'MAIN', to: 'SHOP', lines: (i % 2 ? pair : [...pair].reverse()).map((item) => ({ item, quantity: 1 })),
    })));
    expect(outcomes(await allAtOnce(clerks, (clerk, i) => room.post(drafts[i].id, clerk)))).toEqual({ ok: 40 });
    expect([await inMain(pair[0]), await inMain(pair[1])]).toEqual([60, 60]);
  });

  // Two people change the header at once, one the type and one what goes with it. Each change is right by itself, and together they are not.
  // Written beneath the app, because the app refuses such a header when one person writes it.
  describe('A header that two people changed into something that does not fit', () => {
    const NO_REASON = { code: 'REASON_NOT_OF_TYPE', message: expect.stringMatching(/^The reason of SM-\d+ does not fit its type\. Choose another one, then post it\.$/) };
    const receipt = async () => room.draft({ type: 'receipt', to: 'MAIN', lines: [{ item: await newDesk(), quantity: 5 }] });

    it.each([
      { sets: "reason = 'own_use'", refusal: NO_REASON },
      { sets: 'to_warehouse = null', refusal: { code: 'WAREHOUSE_MISSING', message: expect.stringMatching(/^SM-\d+ has no warehouse\. Choose one, then post it\.$/) } },
    ])('is not posted: $sets', async ({ sets, refusal }) => {
      const draft = await receipt();
      await room.app.database.query(`update erp_stock_movement set ${sets} where id = '${draft.id}'`);
      expect(await room.post(draft.id)).toMatchObject(refusal);
      expect(await room.status(draft.id)).toBe('draft');
    });

    it('nor when the change is saved while Post waits for it', async () => {
      const draft = await receipt();
      const change = room.app.database.query(
        `begin; update erp_stock_movement set reason = 'own_use' where id = '${draft.id}'; select pg_sleep(3); commit`,
      );
      await later(500);
      expect(await room.post(draft.id)).toMatchObject(NO_REASON);
      await change;
      expect(await room.status(draft.id)).toBe('draft');
    });

    it.each([
      { type: 'transfer' as const, from: 'MAIN', to: 'SHOP', sets: "reason = 'scrap'", left: 'reason' },
      { type: 'receipt' as const, to: 'MAIN', sets: 'from_warehouse = to_warehouse', left: 'from_warehouse' },
      { type: 'issue' as const, from: 'MAIN', sets: 'to_warehouse = from_warehouse', left: 'to_warehouse' },
    ])('and a $type is posted without the $left that was left on it', async ({ sets, left, ...movement }) => {
      const item = await newDesk(5);
      const draft = await room.draft({ ...movement, lines: [{ item, quantity: 5 }] });
      await room.app.database.query(`update erp_stock_movement set ${sets} where id = '${draft.id}'`);
      expect(await room.post(draft.id)).toMatchObject({ ok: true });
      expect((await room.rows('erp_stock_movement', { id: draft.id }))[0]).toMatchObject({ status: 'posted', [left]: null });
    });
  });

  it.each([
    { what: 'base unit', sets: "base_unit = 'KGM'" },
    { what: 'decimals', sets: 'decimals = 0' },
    { what: 'batches', sets: 'batch_tracked = true' },
  ])('an item whose $what changes while Post waits for its balance is not posted', async ({ sets }) => {
    const item = await newDesk(5);
    await room.app.database.query(`update erp_item set decimals = 1 where id = '${room.idOf(item)}'`);
    // Each line is half a desk, and together they are a whole one.
    const draft = await room.draft({ type: 'issue', from: 'MAIN', lines: [{ item, quantity: 0.5 }, { item, quantity: 0.5 }] });
    const change = room.app.database.query(
      `begin; select 1 from erp_stock_balance where item = '${room.idOf(item)}' for update; select pg_sleep(3);
       update erp_item set ${sets} where id = '${room.idOf(item)}'; commit`,
    );
    await later(500);
    expect(await room.post(draft.id)).toMatchObject({
      code: 'ITEM_CHANGED', message: `The base unit, the decimals or the batch setting of ${item} was changed at this moment, so nothing was posted. Try again.`,
    });
    await change;
    expect(await room.status(draft.id)).toBe('draft');
    expect(await inMain(item)).toBe(5);
  });

  // By the sentence, because the data API gives the refusal of a hook no code of its own. The hook says the first, to a line that found a draft and waited for the movement. The platform says the
  // second, to one that finds the movement posted (`closedStates`), before any hook runs.
  const hasWaited = (number: string) => ({ message: `${number} has just been posted, so your change was not saved.` });
  const CAME_AFTER = 'This Stock Movement cannot be changed or deleted in its current status, and neither can its lines';

  it('a line that waits while someone posts is told that the movement has just been posted, and one that comes after it is refused for the status', async () => {
    const item = await newDesk();
    const draft = await room.draft({ type: 'receipt', to: 'MAIN', lines: [{ item, quantity: 1 }] });
    const held = room.app.database.query(`begin; select 1 from erp_stock_movement where id = '${draft.id}' for update; select pg_sleep(3); commit`);
    const add = () => room.addLine(draft.id, { item, quantity: 1 });
    const [posted, waited] = await Promise.all([later(500).then(() => room.post(draft.id)), later(1500).then(add), held]);
    expect(posted).toMatchObject({ ok: true });
    expect(waited).toMatchObject({ ok: false, status: 409, ...hasWaited(draft.number) });
    expect(await add()).toMatchObject({ ok: false, status: 409, message: CAME_AFTER });
    expect(await room.rows('erp_stock_movement_line', { stock_movement: draft.id })).toHaveLength(1);
    expect(await inMain(item)).toBe(1);
  });

  it('lines that several people add at once each get a number of their own, also while someone posts', async () => {
    const item = await newDesk();
    const draft = await room.draft({ type: 'receipt', to: 'MAIN', lines: [{ item, quantity: 1 }] });
    const statusNow = async () => (await room.app.database.query<{ status: string }>(`select status from erp_stock_movement where id = '${draft.id}'`))[0].status;
    const [added] = await Promise.all([
      Promise.all(clerks.slice(0, 20).map(async (clerk) => ({ ...(await room.addLine(draft.id, { item, quantity: 1 }, clerk)), statusThen: await statusNow() }))),
      later(300).then(() => room.post(draft.id)),
    ]);
    const numbers = (await room.rows('erp_stock_movement_line', { stock_movement: draft.id })).map((line) => Number(line.line_number));
    expect(new Set(numbers).size).toBe(numbers.length);
    expect(numbers.length).toBe(added.filter(({ ok }) => ok).length + 1);
    // The second sentence is right only if the movement was posted by then.
    for (const { statusThen, ...refused } of added.filter(({ ok }) => !ok))
      expect(refused).toMatchObject({ status: 409, ...(refused.message === CAME_AFTER && statusThen === 'posted' ? {} : hasWaited(draft.number)) });
    const ledger = await room.rows('erp_stock_ledger', { source_record: draft.id });
    expect(ledger.map((row) => Number(row.source_line_number)).sort()).toEqual([...numbers].sort());
  });

  it('lines that move both ways between two drafts at once do not block each other', async () => {
    const item = await newDesk();
    const lines = Array.from({ length: 5 }, () => ({ item, quantity: 1 }));
    const [one, two] = [await room.draft({ type: 'receipt', to: 'MAIN', lines }), await room.draft({ type: 'receipt', to: 'MAIN', lines })];
    const moved = await Promise.all([
      ...one.lines.map((line, i) => room.editLine(line, { stock_movement: two.id }, clerks[i])),
      ...two.lines.map((line, i) => room.editLine(line, { stock_movement: one.id }, clerks[i + 5])),
    ]);
    expect(outcomes(moved)).toEqual({ ok: 10 });
    for (const { id } of [one, two]) {
      const numbers = (await room.rows('erp_stock_movement_line', { stock_movement: id })).map((line) => Number(line.line_number));
      expect(numbers.sort((a, b) => a - b)).toEqual([6, 7, 8, 9, 10]);
    }
  });

  // Both have read the line before either is saved, and wait for its movement in this order.
  describe('Two people change one line of a draft at once', () => {
    const oneThenTheOther = async (movement: string, first: () => Promise<Answer>, second: () => Promise<Answer>) => {
      const held = room.app.database.query(`begin; select 1 from erp_stock_movement where id = '${movement}' for update; select pg_sleep(3); commit`);
      const answers = await Promise.all([later(500).then(first), later(1500).then(second), held]);
      return answers.slice(0, 2) as Answer[];
    };
    /** An item in boxes of so many. */
    const boxed = async (holds: number) => {
      const item = await newDesk();
      await room.create('masterData', 'erp_item_unit', { item: room.idOf(item), unit: 'XBX', base_units_per_unit: holds });
      return item;
    };

    it.each([
      { change: 'the item and the quantity', other: (item: string) => ({ item: room.idOf(item) }), one: { quantity: 3 }, saved: [3, 'XBX', 12, 36] },
      { change: 'the item and the unit', other: (item: string) => ({ item: room.idOf(item) }), one: { unit: 'H87' }, saved: [2, 'H87', 1, 2] },
      { change: 'the unit and the quantity', other: () => ({ unit: 'H87' }), one: { quantity: 3 }, saved: [3, 'H87', 1, 3] },
    ])('$change: the base quantity belongs to what the line has in the end', async ({ other, one, saved }) => {
      for (const swapped of [false, true]) {
        const [tens, twelves] = [await boxed(10), await boxed(12)];
        const draft = await room.draft({ type: 'receipt', to: 'MAIN', lines: [{ item: tens, quantity: 2, unit: 'XBX' }] });
        const [line] = draft.lines;
        const changes = [() => room.editLine(line, other(twelves), clerks[0]), () => room.editLine(line, one, clerks[1])];
        if (swapped) changes.reverse();
        expect(outcomes(await oneThenTheOther(draft.id, changes[0], changes[1]))).toEqual({ ok: 2 });
        const [now] = await room.rows('erp_stock_movement_line', { id: line });
        expect([now.quantity, now.unit, now.base_units_per_unit, now.base_quantity].map((value) => (value === now.unit ? value : Number(value)))).toEqual(saved);
      }
    });

    it('a line that has gone to another movement is not changed as a line of the first', async () => {
      const [one, two] = [await room.draft({ type: 'receipt', to: 'MAIN', lines: [{ item: await newDesk(), quantity: 2 }] }), await room.draft({ type: 'receipt', to: 'MAIN', lines: [] })];
      const [line] = one.lines;
      const [moved, changed] = await oneThenTheOther(one.id,
        () => room.editLine(line, { stock_movement: two.id }, clerks[0]),
        () => room.editLine(line, { quantity: 5 }, clerks[1]),
      );
      expect(moved).toMatchObject({ ok: true });
      expect(changed).toMatchObject({ status: 409, message: `Many people are changing ${two.number} right now, so your change was not saved. Try again.` });
      const [now] = await room.rows('erp_stock_movement_line', { id: line });
      expect([now.stock_movement, Number(now.quantity), Number(now.base_quantity)]).toEqual([two.id, 2, 2]);
    });
  });

  it('a balance row at zero takes the base unit the item has by now', async () => {
    const item = await newDesk(3);
    await room.issue('MAIN', [{ item, quantity: 3 }]);
    await room.app.database.query(`update erp_item set base_unit = 'KGM' where id = '${room.idOf(item)}'`);
    await room.receive('MAIN', [{ item, quantity: 2 }]);
    const [balance] = await room.rows('erp_stock_balance', { item: room.idOf(item) });
    expect([Number(balance.on_hand), balance.unit]).toEqual([2, 'KGM']);
    expect((await room.rows('erp_stock_ledger', { item: room.idOf(item) })).map(({ unit }) => unit).sort()).toEqual(['H87', 'H87', 'KGM']);
  });

  it('an AI agent finds Post over MCP, but does not post in the place of a person', async () => {
    const desk = await newDesk();
    const { id } = await room.draft({ type: 'receipt', to: 'MAIN', lines: [{ item: desk, quantity: 1 }] });
    const ask = async (user: User, name: string, args: object) => {
      const { token } = (await user.call('POST', '/auth/sign-in/email', { email: user.email, password: user.password })).data;
      const answer = await fetch(`${room.app.origin}/api/v1/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}` },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
      });
      return answer.text();
    };
    expect(await ask(clerks[0], 'list_actions', {})).toContain('erp_post_movement');
    expect(await ask(room.users.employee, 'list_actions', {})).not.toContain('erp_post_movement');
    const post = { objectName: 'erp_stock_movement', actionName: 'erp_post_movement', recordId: id };
    expect(await ask(clerks[0], 'run_action', post)).toContain('ACTION_CONFIRMATION_REQUIRED');
    expect(await room.status(id)).toBe('draft');
  });

  // Rule 8. One Post against others who change or delete the same document, a few milliseconds apart: whatever wins, the document
  // and the ledger say the same. Without the hooks 3 to 51 of 60 documents differed (docs/stages/01/trials.md).
  describe('A document that is changed while it is posted', () => {
    let desk: string;
    beforeAll(async () => {
      desk = await newDesk(100_000);
    });
    const REASONS = ['scrap', 'own_use', 'sample', 'other', 'sale'];
    type Draft = Awaited<ReturnType<typeof issue>>;

    /**
     * Races 40 documents. Answers how each ended, as the document and as the ledger have it. In the first two rounds the test holds the
     * document until both sides wait for it, so each side is first once for certain. These two run one after the other: ten edits that wait
     * take all database connections of the server, and Post of the other round would not get as far as its own document. The rest run two
     * at a time. There Post starts up to 150 ms after the others, and either may be first.
     */
    const race = async (others: (draft: Draft, round: number) => Promise<Answer>[]) => {
      const ends: { posting: Answer; others: Answer[]; movement?: Record<string, any>; line?: Record<string, any>; ledger: Record<string, any>[] }[] = [];
      const run = async (round: number) => {
        const draft = await issue(desk, 5);
        const [othersFirst, postFirst] = [round === 0, round === 1];
        const hold = `begin; select 1 from erp_stock_movement where id = '${draft.id}' for update; select pg_sleep(3); commit`;
        const held = othersFirst || postFirst ? room.app.database.query(hold) : null;
        if (held) await later(500);
        const [posting, rest] = await Promise.all([
          later(othersFirst ? 1500 : postFirst ? 0 : (round % 4) * 50).then(() => room.post(draft.id, clerks[0])),
          later(postFirst ? 1500 : 0).then(() => Promise.all(others(draft, round))),
        ]);
        await held;
        if (othersFirst) expect(rest.some(({ ok }) => ok)).toBe(true);
        if (postFirst) expect([posting.ok, rest.some(({ ok }) => ok)]).toEqual([true, false]);
        const [movement] = await room.rows('erp_stock_movement', { id: draft.id });
        const [line] = await room.rows('erp_stock_movement_line', { stock_movement: draft.id });
        ends.push({ posting, others: rest, movement, line, ledger: await room.rows('erp_stock_ledger', { source_record: draft.id }) });
      };
      await run(0);
      await run(1);
      let next = 2;
      const worker = async () => {
        while (next < 40) await run(next++);
      };
      await Promise.all([worker(), worker()]);
      for (const { posting, movement, line, ledger } of ends) {
        expect(movement?.status === 'posted').toBe(posting.ok);
        expect(ledger.map((row) => [row.reason, -Number(row.quantity)])).toEqual(posting.ok ? [[movement!.reason, Number(line!.quantity)]] : []);
      }
      return ends;
    };
    const tenEdits = (round: number, edit: (i: number) => Promise<Answer>) =>
      Array.from({ length: 10 }, (_, i) => later(i * 25 + (round % 5) * 5).then(() => edit(i)));

    it('EX-01-41 A line changed while its document is posted', async () => {
      const ends = await race((draft, round) => tenEdits(round, (i) => room.editLine(draft.lines[0], { quantity: 10 + i }, clerks[1])));
      expect(outcomes(ends.map(({ posting }) => posting))).toEqual({ ok: 40 });
      expect(ends.flatMap(({ others }) => others).some(({ ok }) => ok)).toBe(true);
    });

    it('EX-01-50 The reason is changed while a clerk posts', async () => {
      const ends = await race((draft, round) =>
        tenEdits(round, (i) => clerks[1].call('PATCH', `/data/erp_stock_movement/${draft.id}`, { reason: REASONS[i % 5] })));
      expect(ends.filter(({ movement, posting }) => movement!.reason === 'scrap' && posting.ok)).toEqual([]);
      expect(outcomes(ends.map(({ posting }) => posting).filter(({ ok }) => !ok))).toEqual(
        ends.some(({ posting }) => !posting.ok) ? { REASON_NOT_ALLOWED: expect.any(Number) } : {},
      );
    });

    it('a line deleted while its document is posted', async () => {
      const ends = await race((draft, round) => [
        later((round % 20) * 8).then(() => clerks[1].call('DELETE', `/data/erp_stock_movement_line/${draft.lines[0]}`)),
      ]);
      expect(outcomes(ends.map(({ posting }) => posting).filter(({ ok }) => !ok))).toEqual(
        ends.some(({ posting }) => !posting.ok) ? { NO_LINES: expect.any(Number) } : {},
      );
    });

    it('a movement deleted while it is posted', async () => {
      const ends = await race((draft, round) => [
        later((round % 20) * 8).then(() => room.call('manager', 'DELETE', `/data/erp_stock_movement/${draft.id}`)),
      ]);
      for (const { posting, others, movement } of ends) expect([posting.ok, others[0].ok]).toEqual(movement ? [true, false] : [false, true]);
    });
  });
});
