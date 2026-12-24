import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { day, UNITS } from '../fixtures/stock-company';
import type { Answer, User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { runStockroom } from '../movements/stockroom';

const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));

describe('Master data with several people at once', () => {
  let room: Awaited<ReturnType<typeof runStockroom>>;
  beforeAll(async () => {
    room = await runStockroom();
    // A receipt dated in a closed period is refused, and leaves an empty balance row behind.
    await room.closeThrough(day(-1));
  });
  afterAll(async () => {
    await room?.addsUp();
    await room?.close();
  });

  let items = 0;
  const newItem = async () => {
    const code = `PART-${++items}`;
    room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: UNITS.piece, decimals: 0 })).id);
    return code;
  };
  const receiptOf = (item: string, date = day()) => room.draft({ type: 'receipt', to: 'MAIN', date, lines: [{ item, quantity: 5 }] });

  // In the first two rounds the test holds the empty balance row until both sides wait for it, so each is first once for certain. In the
  // others the change starts up to 90 ms after Post, and either may be first.
  it('Rule 4: a base unit changed beside the first posting', async () => {
    for (let round = 0; round < 12; round++) {
      const part = await newItem();
      const item = room.idOf(part);
      expect((await room.post((await receiptOf(part, day(-1))).id)).code).toBe('PERIOD_CLOSED');
      const receipt = await receiptOf(part);
      const [changeFirst, postFirst] = [round === 0, round === 1];
      const hold = `begin; select 1 from erp_stock_balance where item = '${item}' for update; select pg_sleep(3); commit`;
      const held = changeFirst || postFirst ? room.app.database.query(hold) : null;
      if (held) await later(500);
      const [posted, changed] = await Promise.all([
        later(changeFirst ? 1000 : 0).then(() => room.post(receipt.id)),
        later(changeFirst ? 0 : postFirst ? 1000 : (round - 2) * 10).then(() =>
          room.call('masterData', 'PATCH', `/data/erp_item/${item}`, { base_unit: UNITS.kilogram, decimals: 3 }),
        ),
      ]);
      await held;

      // Exactly one of them, and the ledger, the balance and the item name one unit.
      expect([posted.ok, changed.ok].filter(Boolean), `${posted.message} / ${changed.message}`).toHaveLength(1);
      if (changeFirst) expect(posted.code).toBe('ITEM_CHANGED');
      if (postFirst) expect(posted.ok).toBe(true);
      if (posted.ok) expect(changed.message).toBe(`${part} has already moved in stock, so its base unit, its decimals and whether it is kept in batches cannot change any more.`);
      else expect(['ITEM_CHANGED', 'UNIT_NOT_OF_ITEM']).toContain(posted.code);
      const unit = posted.ok ? UNITS.piece : UNITS.kilogram;
      const [{ base_unit }] = await room.rows('erp_item', { id: item });
      const balances = await room.rows('erp_stock_balance', { item });
      const ledger = await room.rows('erp_stock_ledger', { item });
      expect([base_unit, balances.map((row) => row.unit), ledger.map((row) => row.unit)]).toEqual([unit, [unit], posted.ok ? [unit] : []]);
      // What rule 4 keeps may be sent along unchanged.
      const decimals = posted.ok ? 0 : 3;
      expect((await room.call('masterData', 'PATCH', `/data/erp_item/${item}`, { name: 'Oak Desk', base_unit, decimals })).ok).toBe(true);
    }
  });

  // JavaScript puts the id with "B" first, the database the one with "a". The test holds the second until both wait for a row.
  it('The code changes while the item is transferred between rows that the database sorts otherwise than the app', async () => {
    const part = await newItem();
    const item = room.idOf(part);
    for (const warehouse of ['MAIN', 'SHOP']) await room.receive(warehouse, [{ item: part, quantity: 10 }]);
    await room.app.database.query(`update erp_stock_balance set id = case warehouse when '${room.idOf('MAIN')}' then 'a' else 'B' end || id where item = '${item}'`);
    const [first] = await room.app.database.query<{ id: string }>(`select id from erp_stock_balance where item = '${item}' order by id`);
    expect(first.id).toMatch(/^a/);
    const transfer = await room.draft({ type: 'transfer', from: 'MAIN', to: 'SHOP', lines: [{ item: part, quantity: 1 }] });
    const held = room.app.database.query(`begin; select 1 from erp_stock_balance where id = '${first.id}' for update; select pg_sleep(3); commit`);
    const [recoded, posted] = await Promise.all([
      later(500).then(() => room.call('masterData', 'PATCH', `/data/erp_item/${item}`, { code: `${part}-A` })),
      later(1500).then(() => room.post(transfer.id)),
      held,
    ]);
    expect(outcomes([recoded, posted])).toEqual({ ok: 2 });
  });

  // A refused receipt leaves balances at zero, which a deletion takes along. The test holds one of the two until both wait for a row.
  it.each([
    { what: 'item', object: 'erp_item' },
    { what: 'warehouse', object: 'erp_warehouse' },
  ])('deleting the $what beside its first posting: the posting goes on, and the deletion is refused in words', async ({ what, object }) => {
    const code = `NEW-${what}`.toUpperCase();
    room.know(code, (await room.create('masterData', object, { code, name: code, ...(what === 'item' ? { base_unit: UNITS.piece, decimals: 0, batch_tracked: true } : { keeper: (await room.rows('erp_warehouse'))[0].keeper }) })).id);
    if (what === 'item') for (const batch of ['FIRST', 'SECOND']) await room.batch(code, batch);
    const lines = what === 'item' ? ['FIRST', 'SECOND'].map((batch) => ({ item: code, batch, quantity: 5 })) : [{ item: await newItem(), quantity: 5 }, { item: await newItem(), quantity: 5 }];
    const receipt = (date: string) => room.draft({ type: 'receipt', to: what === 'item' ? 'MAIN' : code, date, lines });
    expect((await room.post((await receipt(day(-1))).id)).code).toBe('PERIOD_CLOSED');

    const { query } = room.app.database;
    const where = `${what} = '${room.idOf(code)}'`;
    const [first, second] = await query<{ id: string }>(`select id from erp_stock_balance where ${where} order by ctid`);
    await query(`update erp_stock_balance set id = 'a' || id where id = '${first.id}'`);
    await query(`update erp_stock_balance set id = 'B' || id where id = '${second.id}'`);
    const { id } = await receipt(day());
    const held = query(`begin; select 1 from erp_stock_balance where id = 'a${first.id}' for update; select pg_sleep(3); commit`);
    const [deleted, posted] = await Promise.all([
      later(500).then(() => room.call('masterData', 'DELETE', `/data/${object}/${room.idOf(code)}`)),
      later(1500).then(() => room.post(id)),
      held,
    ]);
    expect(posted).toMatchObject({ ok: true });
    expect(deleted).toMatchObject({ code: 'DELETE_RESTRICTED', message: expect.stringContaining('is still referenced by') });
    const balances = await room.rows('erp_stock_balance', { [what]: room.idOf(code) });
    const goods = balances.filter(({ batch }) => what === 'warehouse' || batch);
    expect(goods.map(({ on_hand }) => Number(on_hand))).toEqual([5, 5]);
    // An item with batches has one more row in the warehouse, without a batch and always at zero: the lock of its reservations (src/posting/posting.ts).
    expect(balances.filter((balance) => !goods.includes(balance)).map(({ on_hand }) => Number(on_hand))).toEqual(what === 'item' ? [0] : []);
  });

  it('The codes of two items change back and forth while forty people transfer and issue them', async () => {
    const parts = [await newItem(), await newItem()];
    for (const warehouse of ['MAIN', 'SHOP']) await room.receive(warehouse, parts.map((item) => ({ item, quantity: 1000 })));
    for (const item of parts) await room.create('manager', 'erp_reorder_level', { item: room.idOf(item), warehouse: room.idOf('MAIN'), minimum: 1, target: 2 });
    const clerks = await room.app.users(40, 'erp_stock_clerk');
    const keepers = await room.app.users(2, 'erp_master_data');
    const documents = await Promise.all(clerks.flatMap((clerk, i) => [0, 1, 2].map(async (n) => {
      const [here, there] = i % 2 ? ['MAIN', 'SHOP'] : ['SHOP', 'MAIN'];
      // Half of them name the items in the other order.
      const lines = (n % 2 ? parts : [...parts].reverse()).map((item) => ({ item, quantity: 1 }));
      return { clerk, id: (await room.draft(n === 2 ? { type: 'issue', from: here, lines } : { type: 'transfer', from: here, to: there, lines }, clerk)).id };
    })));

    let posting = true;
    const recoded: Answer[] = [];
    const recode = async (keeper: User, codes: string[]) => {
      for (let i = 0; posting; i++)
        for (const part of parts) recoded.push(await keeper.call('PATCH', `/data/erp_item/${room.idOf(part)}`, { code: part + codes[i % 2] }));
    };
    const [posted] = await Promise.all([
      Promise.all(documents.map(({ clerk, id }) => room.post(id, clerk))).finally(() => (posting = false)),
      recode(keepers[0], ['-A', '-B']),
      recode(keepers[1], ['-C', '-D']),
    ]);
    expect(outcomes(posted)).toEqual({ ok: 120 });
    expect(outcomes(recoded)).toEqual({ ok: recoded.length });
    // Every copy is the code in force, whoever came last.
    for (const part of parts) {
      const id = room.idOf(part);
      const [{ code }] = await room.rows('erp_item', { id });
      const copies = [...(await room.rows('erp_stock_balance', { item: id })), ...(await room.rows('erp_reorder_level', { item: id }))];
      expect(copies.map(({ item_code }) => item_code)).toEqual([code, code, code]);
    }
  }, 300_000);

  it('One barcode given to two items', async () => {
    const people = await room.app.users(2, 'erp_master_data');
    for (let round = 0; round < 10; round++) {
      const parts = [await newItem(), await newItem()];
      const barcode = `40000${round}`;
      const answers = await allAtOnce(people, (person, i) => person.call('PATCH', `/data/erp_item/${room.idOf(parts[i])}`, { barcode }));
      expect(outcomes(answers).ok).toBe(1);
      expect(await room.rows('erp_item', { barcode })).toHaveLength(1);
    }
  });
});
