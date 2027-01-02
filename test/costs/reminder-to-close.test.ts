import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { openClosing, type Closingroom } from './closing-room';

/** Rule 411 of docs/stages/07/design.md. */
describe('A reminder to close', () => {
  let room: Closingroom;
  // The room has none of the app's own data, and so no row of Settings.
  beforeAll(async () => { room = await openClosing(); await room.stack.seed('erp_settings', [{ key: 'settings' }]); });
  afterAll(() => room?.close());
  beforeEach(async () => {
    await room.start();
    for (const object of ['erp_stock_open', 'erp_accounts_open']) await room.remove(object);
    await settings({ remind_stock_after: 45, remind_accounts_after: 45 });
  });
  const settings = async (values: Record<string, unknown>) => {
    const [{ id }] = await room.rows('erp_settings', { key: 'settings' });
    for (const [field, value] of Object.entries(values))
      expect(await room.call(field === 'remind_stock_after' ? 'masterData' : 'accountsManager', 'PATCH', `/data/erp_settings/${id}`, { [field]: value })).toMatchObject({ ok: true });
  };
  const closeStock = async (through: number) => expect(await room.call('manager', 'POST', '/data/erp_stock_closing', { closed_through: day(through) })).toMatchObject({ ok: true });
  const closeAccounts = async (through: number) => expect(await room.call('accountsManager', 'POST', '/actions/erp_accounts_closing/erp_close_accounts', { params: { closed_through: day(through) } })).toMatchObject({ ok: true });
  /** Since when the page says it is open, on a day so many days from today, and null when it says nothing. */
  const reminds = async (of: 'stock' | 'accounts', on = 0) => {
    const [row] = await room.rows(`erp_${of}_open`);
    return row?.remind_from && String(row.remind_from).slice(0, 10) <= day(on) ? String(row.open_since).slice(0, 10) : null;
  };
  const look = async () => expect(await room.run('erp_look_how_long_open')).toBeUndefined();

  it('EX-07-276: not closed for 45 days', async () => {
    await closeStock(-45);
    await closeAccounts(-46);
    expect([await reminds('stock'), await reminds('accounts')]).toEqual([null, day(-45)]);
    expect([await reminds('stock', 1), await reminds('accounts', 1)]).toEqual([day(-44), day(-45)]);
    await closeStock(-1);
    expect([await reminds('stock', 1), await reminds('accounts', 1)]).toEqual([null, day(-45)]);
    await settings({ remind_stock_after: null, remind_accounts_after: null });
    await look();
    expect([await reminds('stock', 900), await reminds('accounts', 900)]).toEqual([null, null]);
  });

  it('counts from the first day of the ledgers where nothing was ever closed', async () => {
    await look();
    expect(await room.rows('erp_stock_open')).toMatchObject([{ open_since: null, remind_from: null }]);
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 5 }], { date: day(-45) });
    await look();
    expect([await reminds('stock'), await reminds('stock', 1)]).toEqual([null, day(-45)]);
    await room.receive('MAIN', [{ item: 'DESK', quantity: 1, unit_cost: 5 }], { date: day(-50) });
    await look();
    expect([await reminds('stock'), await reminds('accounts')]).toEqual([day(-50), day(-50)]);
    // Opened again to an earlier day, the days count from there.
    await closeStock(-10);
    await closeStock(-60);
    expect(await reminds('stock')).toBe(day(-59));
  });

  it('days that somebody emptied before anything was posted stay empty', async () => {
    await settings({ remind_stock_after: null, remind_accounts_after: null });
    await look();
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 5 }], { date: day(-100) });
    await look();
    const [row] = await room.rows('erp_settings', { key: 'settings' });
    expect([row.remind_stock_after ?? null, row.remind_accounts_after ?? null]).toEqual([null, null]);
    expect([await reminds('stock', 900), await reminds('accounts', 900)]).toEqual([null, null]);
  });

  it('an installation from before the reminder gets 45 days once', async () => {
    const [{ id }] = await room.rows('erp_settings', { key: 'settings' });
    await room.write('erp_settings', { id, remind_stock_after: null, remind_accounts_after: null });
    for (const object of ['erp_stock_open', 'erp_accounts_open']) await room.remove(object);
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 5 }], { date: day(-46) });
    await look();
    expect(await room.rows('erp_settings', { key: 'settings' })).toMatchObject([{ remind_stock_after: 45, remind_accounts_after: 45 }]);
    expect([await reminds('stock'), await reminds('accounts')]).toEqual([day(-46), day(-46)]);
  });

  it('is only for the stock manager and the accounts manager', async () => {
    await closeStock(-50);
    const reads = async (who: 'clerk' | 'manager' | 'accounts' | 'accountsManager', object: string) => (await room.call(who, 'GET', `/data/${object}`)).status;
    expect(await Promise.all((['clerk', 'manager', 'accounts', 'accountsManager'] as const).map((who) => reads(who, 'erp_stock_open')))).toEqual([403, 200, 403, 403]);
    expect(await Promise.all((['clerk', 'manager', 'accounts', 'accountsManager'] as const).map((who) => reads(who, 'erp_accounts_open')))).toEqual([403, 403, 403, 200]);
  });
});
