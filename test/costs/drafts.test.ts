import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, type Role } from '../fixtures/stock-company';
import { openCosts, type Costsroom } from './costs-office';

/** Who writes which draft: the roles of docs/stages/03/design.md. */
describe('A draft of a cost entry', () => {
  let room: Costsroom;
  beforeAll(async () => {
    room = await openCosts();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());

  it.each([
    ['manager', 'set_cost', 'added_cost'],
    ['accounts', 'added_cost', 'set_cost'],
  ] as const)('%s creates, changes and deletes those of the kind %s and no other', async (role, own, other) => {
    const movement = await room.receive('MAIN', [{ item: 'DESK', quantity: 1 }], { date: day(0) });
    const [{ id: movement_line }] = await room.rows('erp_stock_movement_line', { stock_movement: movement.id });
    const call = async (method: string, path: string, values?: Record<string, unknown>, by: Role = role) => {
      const { ok, status, code, message } = await room.call(by, method, `/data/${path}`, values);
      return ok || { status, code, message };
    };
    const [mine, theirs] = [await room.entered({ kind: own }, [{ movement_line }], 'accountsManager'), await room.entered({ kind: other }, [{ movement_line }], 'accountsManager')];
    const lineOf = async (entry: { id: string }) => (await room.rows('erp_cost_entry_line', { cost_entry: entry.id }))[0].id;
    const said = [];
    said.push(await call('POST', 'erp_cost_entry', { kind: own }), await call('PATCH', `erp_cost_entry/${mine.id}`, { note: 'x' }), await call('POST', 'erp_cost_entry_line', { cost_entry: mine.id, movement_line }));
    said.push(await call('PATCH', `erp_cost_entry_line/${await lineOf(mine)}`, { unit_cost: 1 }), await call('DELETE', `erp_cost_entry_line/${await lineOf(mine)}`), await call('DELETE', `erp_cost_entry/${mine.id}`));
    expect(said).toEqual(Array(6).fill(true));
    const refused = [
      await call('POST', 'erp_cost_entry', { kind: other }), await call('PATCH', `erp_cost_entry/${theirs.id}`, { note: 'x' }), await call('PATCH', `erp_cost_entry/${theirs.id}`, { kind: own }),
      await call('POST', 'erp_cost_entry_line', { cost_entry: theirs.id, movement_line }), await call('PATCH', `erp_cost_entry_line/${await lineOf(theirs)}`, { unit_cost: 1 }),
      await call('DELETE', `erp_cost_entry_line/${await lineOf(theirs)}`), await call('DELETE', `erp_cost_entry/${theirs.id}`),
    ];
    expect(refused).toEqual(Array(7).fill(expect.objectContaining({ status: 403, code: 'PERMISSION_DENIED' })));
    // Nor does an own one become one of the others.
    const { id } = await room.create(role, 'erp_cost_entry', { kind: own });
    expect(await call('PATCH', `erp_cost_entry/${id}`, { kind: other })).toMatchObject({ status: 403 });
    // Everybody who sees costs reads both.
    expect(await room.call(role, 'GET', `/data/erp_cost_entry/${theirs.id}`)).toMatchObject({ ok: true });
    expect([await call('PATCH', `erp_cost_entry/${theirs.id}`, { note: 'x' }, 'accountsManager'), await call('DELETE', `erp_cost_entry/${theirs.id}`, undefined, 'accountsManager')]).toEqual([true, true]);
  });

  // Post writes the share and the item past the hook that keeps the lines of a posted entry, and a return whether the goods are gone.
  it('nobody passes the hook of a line by sending what the app writes past it', async () => {
    await room.currency('USD');
    const goods = [];
    for (const item of ['DESK', 'SCREW']) {
      const movement = await room.receive('MAIN', [{ item, quantity: 1 }], { date: day(0) });
      goods.push((await room.rows('erp_stock_movement_line', { stock_movement: movement.id }))[0].id);
    }
    const [first, second] = goods;
    const line = async () => (await room.rows('erp_cost_entry_line'))[0];
    const send = async (values: Record<string, unknown>) => room.call('accountsManager', 'PATCH', `/data/erp_cost_entry_line/${(await line()).id}`, values);
    const entry = await room.entered({ kind: 'added_cost', amount: 50 }, [{ movement_line: first }]);
    await send({ movement_line: second, share: 7 });
    const changed = await line();
    // The item is that of the goods. On a draft only the hook writes it.
    expect([changed.movement_line, changed.item, changed.share]).toEqual([second, room.idOf('SCREW'), null]);
    for (const own of [{ item: room.idOf('DESK') }, { goods_gone: true }, { item: room.idOf('DESK'), goods_gone: true }])
      for (const [goods, item] of [[undefined, 'SCREW'], [first, 'DESK'], [second, 'SCREW']] as const) {
        await send({ ...own, ...(goods && { movement_line: goods }) });
        const { item: kept, goods_gone } = await line();
        expect([kept, goods_gone], JSON.stringify([own, goods])).toEqual([room.idOf(item), false]);
      }
    expect(await room.postEntry(entry)).toMatchObject({ ok: true });
    const posted = await line();
    expect(Number(posted.share)).toBe(50);
    for (const values of [{ share: 7 }, { item: room.idOf('DESK') }, { goods_gone: true }, { unit_cost: 3, share: 7 }, { movement_line: first, share: 7 }, { cost_entry: entry.id, share: null, unit_cost: 3 }]) expect(await send(values), JSON.stringify(values)).toMatchObject({ ok: false });
    expect(await line()).toEqual(posted);
  });
});
