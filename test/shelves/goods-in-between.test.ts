import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Ctx } from '../../src/logic/context';
import { postRows } from '../../src/logic/stock/posting';
import { day, UNITS } from '../fixtures/stock-company';
import { openShelfroom, type Shelfroom } from './shelfroom';

/**
 * A row that takes up to its quantity, as a production report does (rule 116 of docs/stages/04/design.md), and goods that come in after it has seen that there are none and before it holds a balance.
 * Two people do that at once in test/postgres/posting.test.ts. Here the goods come at exactly that moment, so that shelves can be looked at too.
 */
describe('Goods that come in while a posting waits', () => {
  let room: Shelfroom;
  beforeAll(async () => {
    room = await openShelfroom();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.fresh());

  const taking = async (date: string, comes: () => Promise<unknown>) => {
    const { id } = await room.draft({ type: 'issue', from: 'MAIN', lines: [] });
    const engine = room.stack.kernel.getService<any>('objectql');
    const [{ organization_id }] = await room.rows('erp_stock_movement', { id });
    const [{ id: user }] = await room.rows('sys_user', { email: 'manager@example.com' });
    const api = engine.createContext({ isSystem: true, tenantId: organization_id });
    let came = false;
    const between = {
      object: (name: string) => {
        const rows = api.object(name);
        if (name !== 'erp_stock_balance') return rows;
        return new Proxy(rows, {
          get: (target, field) => field !== 'update' ? (typeof target[field] === 'function' ? target[field].bind(target) : target[field]) : async (...args: unknown[]) => {
            if (!came) {
              came = true;
              await comes();
            }
            return target.update(...args);
          },
        });
      },
    };
    const row = {
      item: room.idOf('DESK'), warehouse: room.idOf('MAIN'), batch: null, quantity: -4, up_to: true, unit: UNITS.piece, date, reason: 'used_in_making',
      source: { object: 'erp_stock_movement', record: id, line: id, line_number: 1, document_number: 'PROBE' },
    };
    let taken = 0;
    const overtaken = await postRows({ api: between, timezone: 'UTC', user: { id: user, systemPermissions: [] } } as unknown as Ctx, {
      today: day(), date, rows: [row], check: async (_, some) => { taken = some[0].taken; },
    });
    return { taken, overtaken: overtaken.map(({ shelf }) => room.codeOfShelf(shelf)).sort() };
  };
  const again = async () => Object.keys(await room.toCountAgain()).map((place) => place.replace(/^DESK MAIN ?/, '') || '–').sort();
  /** Nothing was there when it was counted. */
  const countedEmpty = async () => room.well((await room.counted('DESK', { '–': 0, A1: 0 })).answer);

  /** They are late themselves, and ask for a new count. That is taken away, so that what is left is what the posting asks. */
  const comes = async () => {
    await room.put('DESK', { '–': 6, A1: 2 }, { date: day(-2) });
    for (const { id } of await room.rows('erp_stock_balance')) await room.asSystem('erp_stock_balance', { id, count_again_since: null });
  };

  it('a late one that takes some of them asks for a new count, on every shelf (rule 388)', async () => {
    await countedEmpty();
    expect(await taking(day(-1), comes)).toEqual({ taken: 4, overtaken: ['A1', '–'] });
    expect(await room.on('DESK')).toEqual({ '–': 2, A1: 2 });
    expect(await again()).toEqual(['A1', '–']);
  });

  it('one that takes nothing asks for none, and neither does one of today', async () => {
    await countedEmpty();
    expect(await taking(day(-1), async () => undefined)).toEqual({ taken: 0, overtaken: [] });
    expect(await again()).toEqual([]);
    expect(await taking(day(), comes)).toEqual({ taken: 4, overtaken: [] });
    expect(await again()).toEqual([]);
  });
});
