import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openHeldRoom } from '../quality/held-room';
import { correcting } from './acts';

/** Rule 408 of docs/stages/07/design.md: a decision about held goods is made anew on the hold, and not by a copy of what carried it out. */
describe('Correct, on what carried out a decision about held goods', () => {
  const open = async () => {
    const room = await openHeldRoom();
    return { ...room, ...correcting(room) };
  };
  let room: Awaited<ReturnType<typeof open>>;
  beforeAll(async () => {
    room = await open();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());

  const refusedFor = async (object: string, document: { id: string }, hold: string) => {
    const before = [await room.rows(object), await room.onHand()];
    const refused = await room.correct(object, document);
    expect(refused).toMatchObject({ ok: false, status: 409, code: 'NOT_CORRECTED' });
    expect(refused.message).toContain((await room.heldAs(hold)).hold_number);
    expect([await room.rows(object), await room.onHand()]).toEqual(before);
  };

  it('is refused for goods that went back to the supplier, and names the hold', async () => {
    const order = await room.confirmed('purchase', { with: 'BOARDMILL', lines: [{ item: 'PANEL', quantity: 100 }] });
    const receipt = await room.received({ with: 'BOARDMILL', lines: [{ for: order.lines[0], quantity: 100 }] });
    const { hold } = await room.finishedOf(receipt.lines[0], 8);
    const back = await room.decide(hold, 'back');
    expect(await room.postGoods('purchase', back.data)).toMatchObject({ ok: true });
    await refusedFor('erp_purchase_receipt', back.data, hold);
  });

  it('does not call goods gone that are held', async () => {
    const receipt = await room.receive('MAIN', [{ item: 'PANEL', quantity: 10 }], { supplier: room.idOf('BOARDMILL') });
    await room.finishedOf(receipt.lines[0], 0);
    const other = await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
    expect(await room.hold('DESK', 4)).toMatchObject({ ok: true });
    const refused = await room.correct('erp_stock_movement', other);
    expect(refused).toMatchObject({ ok: false, code: 'NOT_ENOUGH_STOCK' });
    expect(refused.message).toContain('held');
    expect(refused.message).not.toContain('gone already');
  });

  it('is refused for goods that were scrapped', async () => {
    const receipt = await room.receive('MAIN', [{ item: 'PANEL', quantity: 100 }], { supplier: room.idOf('BOARDMILL') });
    const { hold } = await room.finishedOf(receipt.lines[0], 8);
    expect(await room.decide(hold, 'scrap')).toMatchObject({ ok: true });
    const [scrapped] = await room.rows('erp_stock_movement', { movement_type: 'issue' });
    await refusedFor('erp_stock_movement', scrapped as { id: string }, hold);
  });
});
