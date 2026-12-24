import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startApp, type RunningApp, type User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { ledgerDifferences, type StockTables } from '../kit/ledger';

// Proves the kit on a fixture app: it must see a careless issue oversell and a careful one hold.
const TABLES: StockTables = {
  balance: { object: 'fix_item_stock', quantity: 'on_hand' },
  ledger: { object: 'fix_stock_ledger', quantity: 'quantity' },
  keys: [['id', 'item_stock']],
};

describe('issuing stock from many people at once', () => {
  let app: RunningApp;
  let clerks: User[];

  beforeAll(async () => {
    app = await startApp('test/fixtures/stock/objectstack.config.ts');
    clerks = await app.users(40, 'fix_stock_clerk');
  });
  afterAll(() => app?.stop());

  /** An item with its opening stock on the balance and in the ledger. */
  const item = async (quantity: number) => {
    const { id } = await app.owner.create('fix_item_stock', { name: 'Bolt', on_hand: quantity });
    await app.owner.create('fix_stock_ledger', { name: 'Opening stock', item_stock: id, quantity });
    return id;
  };
  const onHand = async (id: string) => {
    const [row] = await app.database.query<{ on_hand: string }>(`select on_hand from fix_item_stock where id = '${id}'`);
    return Number(row.on_hand);
  };
  const issue = (user: User, action: string, lines: { stock: string; quantity: number }[]) =>
    user.action('fix_item_stock', action, { lines });
  const differencesOf = async (...ids: string[]) =>
    (await ledgerDifferences(app.database, TABLES)).filter((difference) => ids.includes(difference.key1));

  // 50 in stock, 40 people take 3 each: 16 × 3 = 48 can be served, and 2 are left.
  it('sees a read-then-write issue oversell', async () => {
    const stock = await item(50);
    const answers = await allAtOnce(clerks, (clerk) => issue(clerk, 'fix_issue_naive', [{ stock, quantity: 3 }]));

    expect(outcomes(answers).ok).toBeGreaterThan(16);
    expect(await differencesOf(stock)).toHaveLength(1);
  });

  it('sees a conditional update serve exactly 16', async () => {
    const stock = await item(50);
    const answers = await allAtOnce(clerks, (clerk) => issue(clerk, 'fix_issue_by_id', [{ stock, quantity: 3 }]));

    expect(outcomes(answers)).toEqual({ ok: 16, NOT_ENOUGH_STOCK: 24 });
    expect(await onHand(stock)).toBe(2);
    expect(await differencesOf(stock)).toEqual([]);
  });

  // Two documents with the same two items, listed in opposite order.
  const crossing = async (action: string, users: User[]) => {
    const stock = [await item(1000), await item(1000)];
    const lines = stock.map((id) => ({ stock: id, quantity: 1 }));
    const answers = await allAtOnce(users, (user, i) => issue(user, action, i % 2 ? lines : [...lines].reverse()));
    return { stock, answers };
  };

  it('sees documents that list the same items in opposite order deadlock', async () => {
    const { stock, answers } = await crossing('fix_issue_as_listed', clerks.slice(0, 10));

    const refused = answers.filter((answer) => !answer.ok);
    expect(refused.length).toBeGreaterThan(0);
    // PostgreSQL's own words on ObjectStack 19.0.0; LOCK_CONFLICT in versions with objectstack#42843.
    for (const answer of refused) expect(`${answer.code}: ${answer.message}`).toMatch(/deadlock detected|LOCK_CONFLICT/);
    // A document that lost is undone as a whole.
    expect(await onHand(stock[0])).toBe(1000 - (answers.length - refused.length));
    expect(await differencesOf(...stock)).toEqual([]);
  });

  it('sees no deadlock when every document takes the items in one order', async () => {
    const { stock, answers } = await crossing('fix_issue_by_id', clerks);

    expect(outcomes(answers)).toEqual({ ok: 40 });
    expect(await onHand(stock[0])).toBe(960);
    expect(await onHand(stock[1])).toBe(960);
    expect(await differencesOf(...stock)).toEqual([]);
  });

  it('sees one item kept on two balance rows, although the sum is right', async () => {
    const { id } = await app.owner.create('fix_item_stock', { name: 'Washer', on_hand: 30 });
    await app.owner.create('fix_item_stock', { name: 'Washer', on_hand: 20 });
    await app.owner.create('fix_stock_ledger', { name: 'Washer', item_stock: id, quantity: 50 });

    const byName = await ledgerDifferences(app.database, { ...TABLES, keys: [['name', 'name']] });
    expect(byName.filter(({ key1 }) => key1 === 'Washer')).toEqual([{ key1: 'Washer', on_hand: '50', ledger: '50', balance_rows: 2 }]);
  });

  it('acts as a user with that role and no more', async () => {
    const stock = await item(50);
    const [outsider] = await app.users(1);

    expect(await issue(outsider, 'fix_issue_by_id', [{ stock, quantity: 3 }])).toMatchObject({ status: 403, code: 'PERMISSION_DENIED' });
    expect(await clerks[0].call('PATCH', `/data/fix_item_stock/${stock}`, { on_hand: 99 })).toMatchObject({ status: 403, code: 'PERMISSION_DENIED' });
    expect(await onHand(stock)).toBe(50);
  });
});

it('fails on purpose, to be taken out again', () => {
  expect(1).toBe(2);
});
