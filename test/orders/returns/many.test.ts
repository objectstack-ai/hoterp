import { afterAll, beforeAll, expect, it } from 'vitest';
import { openReturns, type Returnsroom } from './acts';

// In a file of its own, because emptying the room of so many lines for the next test takes longer than this one.
let room: Returnsroom;
beforeAll(async () => {
  room = await openReturns();
  await room.start();
});
afterAll(() => room?.close());

it('what came back is counted behind thousands of return lines that are not posted', async () => {
  await room.desks(1);
  const order = await room.sold(1);
  const delivery = await room.delivered({ with: 'NORTH', lines: [{ for: order.line, quantity: 1 }] });
  const [early, late, never] = [await room.draftReturn('sales', delivery), await room.draftReturn('sales', delivery), await room.draftReturn('sales', delivery)];
  // As if Return had been pressed again and again. Their ids come before those of the other lines.
  const [{ item, unit, base_unit, sales_order }] = await room.rows('erp_delivery_line', { id: delivery.lines[0] });
  const others = Array.from({ length: 5000 }, (_, i) => ({
    id: `!${String(i).padStart(5, '0')}`, delivery: never.id, order_line: order.line, sales_order, document_status: 'draft', returned_line: delivery.lines[0], item, unit, base_unit, line_number: i + 2, quantity: 1, base_quantity: 1,
  }));
  for (let i = 0; i < others.length; i += 500) await room.stack.seed('erp_delivery_line', others.slice(i, i + 500));
  expect(await room.postGoods('sales', late)).toMatchObject({ ok: true });
  expect(await room.postGoods('sales', early)).toMatchObject({ ok: false, code: 'MORE_THAN_MOVED' });
  expect(await room.pressReturn('sales', delivery)).toMatchObject({ ok: false, code: 'NOTHING_TO_RETURN' });
  expect(await room.reverseGoods('sales', delivery)).toMatchObject({ ok: false, code: 'HAS_RETURN' });
  expect(await room.line('sales', order.line)).toMatchObject({ delivered: 1, returned: 1 });
  await room.addsUp();
  await room.ordersAddUp();
});
