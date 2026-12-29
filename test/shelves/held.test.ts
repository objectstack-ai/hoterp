import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openShelfroom, type Shelfroom } from './shelfroom';

/** What waits for inspection or is held lies on a shelf too, and *Move* carries it: rule 389 of docs/stages/07/design.md. The numbers are those of docs/stages/07/examples.md, part 7E. */
describe('Waiting and held goods on shelves', () => {
  let room: Shelfroom;
  beforeAll(async () => {
    room = await openShelfroom();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.fresh());
  afterEach(() => room.allAddsUp());

  /** On hand, waiting and held of an item on a shelf. */
  const at = async (item: string, shelf: string) => {
    const row = await room.rowOn(item, shelf);
    return [row.on_hand, row.waiting, row.held].map((value) => Number(value ?? 0));
  };
  /** 10 PANEL come without a shelf, wait for inspection, and are carried to B1 with *Move*. */
  const waitingOnB1 = async () => {
    const receipt = await room.receipt('PANEL', 10);
    const [inspection] = await room.inspections();
    return { receipt, inspection };
  };

  it('EX-07-155 waiting goods are moved', async () => {
    const { inspection } = await waitingOnB1();
    expect(await room.move({ type: 'transfer', from: 'MAIN', to: 'MAIN', lines: room.linesOn(['PANEL', 10, null, 'B1']) }))
      .toMatchObject({ ok: false, code: 'NOT_ENOUGH_STOCK', message: expect.stringContaining(inspection.inspection_number) });
    room.well(await room.moveOn('erp_inspection', inspection.id, 'B1'));
    expect(await at('PANEL', 'B1')).toEqual([10, 10, 0]);
    expect(room.codeOfShelf((await room.one(inspection.id)).shelf)).toBe('B1');
    const moved = (await room.ledger()).filter(({ reason }) => reason === 'moved_within');
    expect(moved.map(({ quantity, source_record }) => [quantity, source_record])).toEqual([[-10, inspection.id], [10, inspection.id]]);
  });

  it('EX-07-156 held goods go into the corner', async () => {
    await room.put('DESK', { B1: 10 });
    const hold = room.well(await room.holdOn('DESK', 'B1', 4)).id;
    room.well(await room.moveOn('erp_hold', hold, 'A2'));
    expect([await at('DESK', 'A2'), await at('DESK', 'B1')]).toEqual([[4, 0, 4], [6, 0, 0]]);
    room.well(await room.decide(hold, 'good', 3));
    expect(await at('DESK', 'A2')).toEqual([4, 0, 1]);
  });

  it('EX-07-168 scrapped, moved, and the scrap reversed', async () => {
    await room.put('DESK', { B1: 10 });
    const hold = room.well(await room.holdOn('DESK', 'B1', 4)).id;
    room.well(await room.decide(hold, 'scrap', 1));
    const [scrap] = (await room.rows('erp_stock_movement')).filter(({ movement_type }) => movement_type === 'issue');
    if (scrap.status === 'draft') room.well(await room.post(scrap.id, 'manager'));
    expect(await at('DESK', 'B1')).toEqual([9, 0, 3]);
    room.well(await room.moveOn('erp_hold', hold, 'A2'));
    expect(await room.on('DESK')).toEqual({ A2: 3, B1: 6 });
    room.well(await room.reverse(scrap.id));
    expect([await at('DESK', 'A2'), await at('DESK', 'B1')]).toEqual([[4, 0, 4], [6, 0, 0]]);
    expect((await room.heldAs(hold)).left).toBe(4);
    room.well(await room.decide(hold, 'good', 4));
    expect([await at('DESK', 'A2'), await at('DESK', 'B1')]).toEqual([[4, 0, 0], [6, 0, 0]]);
  });

  it('EX-07-172 a receipt reversed after its goods were moved', async () => {
    const { receipt, inspection } = await waitingOnB1();
    room.well(await room.moveOn('erp_inspection', inspection.id, 'B1'));
    const refused = await room.reverse(receipt.id);
    expect(refused).toMatchObject({ ok: false, code: 'GOODS_WERE_MOVED' });
    expect(refused.message).toContain(inspection.inspection_number);
    expect(refused.message).toContain('B1');
    room.well(await room.moveOn('erp_inspection', inspection.id, '–'));
    room.well(await room.reverse(receipt.id));
    expect(await room.onHand()).toEqual({});
    expect((await room.one(inspection.id)).status).toBe('cancelled');
  });

  it('a decided hold names no shelf and cannot be moved, whoever asks (rule 389)', async () => {
    await room.put('DESK', { B1: 5 });
    const hold = room.well(await room.holdOn('DESK', 'B1', 2)).id;
    room.well(await room.decide(hold, 'good', 2));
    expect((await room.rows('erp_hold', { id: hold }))[0]).toMatchObject({ status: 'decided', shelf: null });
    expect(await room.moveOn('erp_hold', hold, 'A2')).toMatchObject({ ok: false, code: 'HOLD_CLOSED' });
    await expect(room.asSystem('erp_hold', { id: hold, shelf: room.shelfOf('A2') })).rejects.toThrow('so it names no shelf');
    expect(await room.on('DESK')).toEqual({ B1: 5 });
  });
});
