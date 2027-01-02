import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openApprovalRoom } from '../approvals/approval-room';
import type { Role } from '../fixtures/stock-company';
import type { Stockroom } from '../movements/stockroom';
import { withShelves } from './shelfroom';

/** Rule 341 of docs/stages/07/design.md, as part 7E changes it: a transfer that stays in one warehouse needs no approval. */
const openRoom = async () => {
  const room = await openApprovalRoom();
  return { ...room, ...withShelves(room as unknown as Stockroom) }; // its `moved` is another one, which nothing here uses
};

describe('Approval of transfers, with shelves', () => {
  let room: Awaited<ReturnType<typeof openRoom>>;
  beforeAll(async () => {
    room = await openRoom();
    await room.person('BOSS', []);
    await room.person('CARL', ['erp_stock_clerk'], false);
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    await room.empty();
    await room.shelvesOfMain();
    await room.put('DESK', { A1: 10 });
    await room.rules({ transfer: [{ approvers: ['BOSS'] }] });
  });
  afterEach(async () => {
    await room.approvalsAreInStep();
    await room.addsUp();
  });

  const transfer = (to: string, ...lines: Parameters<typeof room.linesOn>) => room.draft({ type: 'transfer', from: 'MAIN', to, lines: room.linesOn(...lines) }, 'CARL' as Role);
  const post = (id: string) => room.pressed('transfer', id, 'CARL');

  it('EX-07-201: put away without asking', async () => {
    expect(await post((await transfer('MAIN', ['DESK', 5, 'A1', 'B1'])).id)).toBe('went on');
    expect(await room.on('DESK')).toEqual({ A1: 5, B1: 5 });
    const { id } = await transfer('SHOP', ['DESK', 5, 'B1']);
    expect(await post(id)).toBe('asks BOSS');
    expect(await room.on('DESK')).toEqual({ A1: 5, B1: 5 });
    expect(await room.call('CARL' as Role, 'POST', `/actions/erp_stock_movement/erp_fill_in_movement/${id}`, { params: {} })).toMatchObject({ ok: false, code: 'WAITS_FOR_APPROVAL' });
    await room.approve('transfer', id);
    expect(await post(id)).toBe('went on');
    expect(await room.on('DESK')).toEqual({ A1: 5 });
  });

  it('a transfer that was approved and then stays in its warehouse goes on, and does not wait to go on any more', async () => {
    const { id } = await transfer('SHOP', ['DESK', 5, 'A1']);
    expect(await post(id)).toBe('asks BOSS');
    await room.approve('transfer', id);
    expect(await room.head('transfer', id)).toMatchObject({ approval: 'approved', to_go_on: true });
    room.well(await room.call('CARL' as Role, 'PATCH', `/data/erp_stock_movement/${id}`, { to_warehouse: room.idOf('MAIN') }));
    const [line] = await room.rows('erp_stock_movement_line', { stock_movement: id });
    room.well(await room.call('CARL' as Role, 'PATCH', `/data/erp_stock_movement_line/${line.id}`, { shelf: room.shelfOf('A1'), to_shelf: room.shelfOf('B1') }));
    expect(await post(id)).toBe('went on');
    expect(await room.head('transfer', id)).toMatchObject({ status: 'posted', to_go_on: false });
    expect(await room.on('DESK')).toEqual({ A1: 5, B1: 5 });
  });
});
