import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UNITS } from '../fixtures/stock-company';
import { openHeldRoom, type HeldRoom } from '../quality/held-room';
import { ownerOf } from './bin';

/** Rule 25a of docs/stages/01/design.md and rule 214 of docs/stages/06-quality/design.md. */
describe('A draft with goods from a hold comes back from the recycle bin', () => {
  let room: HeldRoom;
  beforeAll(async () => {
    room = await openHeldRoom();
  });
  afterAll(() => room?.close());

  it('whole although its box holds more by now, and Post takes no more than is held', async () => {
    const owner = await ownerOf(room as never);
    const item = room.idOf('PANEL');
    const box = await owner.enter('erp_item_unit', { item, unit: UNITS.box, base_units_per_unit: 8 });
    const receipt = await room.receive('MAIN', [{ item: 'PANEL', quantity: 100 }], { supplier: room.idOf('BOARDMILL') });
    const { hold } = await room.finishedOf(receipt.lines[0], 8);
    const { data: draft } = await room.decide(hold, 'back');
    const [{ id }] = await room.rows('erp_stock_movement_line', { stock_movement: draft.id });
    expect(await room.editLine(id, { quantity: 1, unit: UNITS.box })).toMatchObject({ ok: true });

    await owner.remove('erp_stock_movement', draft.id);
    await owner.change('erp_item_unit', box, { base_units_per_unit: 10 });
    expect(await owner.restore('erp_stock_movement', draft.id)).toMatchObject({ ok: true });
    // The most that a person may enter there is still what the hold gave.
    expect(Number((await owner.one('erp_stock_movement_line', id)).base_quantity)).toBe(8);
    expect(await room.post(draft.id)).toMatchObject({ ok: false, code: 'HELD_GOODS_GONE', message: expect.stringContaining('only 8 PANEL-18 are left') });
    expect(await room.editLine(id, { quantity: 8, unit: UNITS.piece })).toMatchObject({ ok: true });
    expect(await room.post(draft.id)).toMatchObject({ ok: true });
    expect(await room.heldAs(hold)).toMatchObject({ status: 'decided', left: 0 });
  });
});
