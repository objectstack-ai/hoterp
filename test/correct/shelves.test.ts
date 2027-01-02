import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { openShelfroom, type Shelfroom } from '../shelves/shelfroom';
import { correcting } from './acts';

const RECEIPT = 'erp_purchase_receipt', DELIVERY = 'erp_delivery', MOVEMENT = 'erp_stock_movement';
type Row = Record<string, any>;

/** Rules 408 and 409 of docs/stages/07/design.md, for goods that lie on shelves. */
describe('Correct, with shelves', () => {
  let room: Shelfroom & ReturnType<typeof correcting>;
  beforeAll(async () => {
    const shelves = await openShelfroom();
    room = { ...shelves, ...correcting(shelves) };
  });
  afterAll(() => room?.close());
  beforeEach(() => room.fresh());
  afterEach(() => room.allAddsUp());

  const postedGoods = (side: 'purchase' | 'sales', draft: Row) => room.postGoods(side, draft as { id: string });

  it('a movement comes along with the shelves of its lines, and its draft is posted as it is', async () => {
    await room.put('DESK', { A1: 10 });
    const carried = await room.carried(['DESK', 4, 'A1', 'B1']);
    const { draft, lines } = await room.corrected(MOVEMENT, carried);
    expect(await room.on('DESK')).toEqual({ A1: 10 });
    expect(lines.map(({ shelf, to_shelf }) => [room.codeOfShelf(shelf), room.codeOfShelf(to_shelf)])).toEqual([['A1', 'B1']]);
    expect(await room.post(draft.id, 'manager')).toMatchObject({ ok: true });
    expect(await room.on('DESK')).toEqual({ A1: 6, B1: 4 });
  });

  it('so do a receipt and a delivery', async () => {
    const line = { item: 'DESK', quantity: 5 };
    const fiveOn = (order_line: string, shelf: string) => ({ for: order_line, quantity: 5, shelf: room.shelfOf(shelf) });
    const [bought, sold] = [await room.confirmed('purchase', { with: 'MILL', lines: [line] }), await room.confirmed('sales', { with: 'NORTH', lines: [line] })];
    const receipt = await room.received({ with: 'MILL', lines: [fiveOn(bought.lines[0], 'A2')] });
    const again = await room.corrected(RECEIPT, receipt);
    expect(room.codeOfShelf(again.lines[0].shelf)).toBe('A2');
    expect(await postedGoods('purchase', again.draft)).toMatchObject({ ok: true });
    expect(await room.on('DESK')).toEqual({ A2: 5 });
    const delivery = await room.delivered({ with: 'NORTH', lines: [fiveOn(sold.lines[0], 'A2')] });
    const { draft, lines } = await room.corrected(DELIVERY, delivery);
    expect(room.codeOfShelf(lines[0].shelf)).toBe('A2');
    expect(await postedGoods('sales', draft)).toMatchObject({ ok: true });
    expect(await room.on('DESK')).toEqual({});
  });

  it('goods that lie on another shelf by now are not gone: the refusal says where they are, and not to enter the difference', async () => {
    const receipt = await room.put('DESK', { A1: 10 });
    await room.carried(['DESK', 10, 'A1', 'B1']);
    // They are in the warehouse on every day, so the window proposes that of the document.
    expect(await room.proposed(MOVEMENT, receipt)).toMatchObject({ date: day(), left: null });
    const refused = await room.correct(MOVEMENT, receipt);
    expect(refused).toMatchObject({ ok: false, code: 'NOT_ENOUGH_STOCK', message: expect.stringContaining('B1') });
    expect(refused.message).not.toMatch(/of its own/);
  });

  it('a count says so on whatever shelf it found the goods', async () => {
    const receipt = await room.put('DESK', { A1: 10 });
    await room.carried(['DESK', 10, 'A1', 'B1']);
    const { number, answer } = await room.counted('DESK', { B1: 9 });
    expect(answer).toMatchObject({ ok: true });
    expect(await room.proposed(MOVEMENT, receipt)).toMatchObject({ counted: expect.stringContaining(number) });
  });
});
