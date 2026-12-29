import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { openBlanketroom, type Blanketroom } from './acts';

/** Order lines that come from a spreadsheet find a blanket order: rule 324 of docs/stages/07/design.md. */
let room: Blanketroom;
beforeAll(async () => {
  room = await openBlanketroom();
});
afterAll(() => room?.close());
beforeEach(() => room.start());

const load = async (csv: string) => {
  const answer = await room.call('sales', 'POST', '/data/erp_sales_order_line/import', { format: 'csv', csv, mappingName: 'erp_sales_order_line_spreadsheet' });
  expect(answer).toMatchObject({ ok: true });
  return answer.data as { created: number };
};
const linesOf = async (order: string) => {
  const lines = (await room.rows('erp_sales_order_line', { sales_order: order })).sort((a, b) => a.line_number - b.line_number);
  return Promise.all(lines.map(({ id }) => room.costs('sales', id)));
};

it('each line of a file gets the agreed price, and one with a price of its own keeps it', async () => {
  const ba = await room.ba({ lines: [{ item: 'DESK', quantity: 100, price: 90, discount: 5 }, { item: 'SCREW', quantity: 1000, price: 0.2 }] });
  const order = await room.typed('sales', { with: 'NORTH', lines: [] });
  expect(await load(`Order,Item,Quantity,Price,Warehouse\n${order.number},DESK,10,,MAIN\n${order.number},SCREW,100,0.15,MAIN\n${order.number},ASSEMBLY,1,55,\n`)).toMatchObject({ created: 3 });
  expect(await linesOf(order.id)).toEqual([
    { price: 90, discount: 5, amount: 855, from: ba.lines[0] }, { price: 0.15, discount: 0, amount: 15, from: ba.lines[1] }, { price: 55, discount: 0, amount: 55, from: null },
  ]);
  expect(Number((await room.head('sales', order)).total)).toBe(925);
  await room.did('sales', 'confirm', order);
  expect(await room.state('sales', ba)).toMatchObject({ taken: 10 });
});
it('of two lines of one file for the same item, Confirm counts both', async () => {
  const ba = await room.ba();
  const order = await room.typed('sales', { with: 'NORTH', lines: [] });
  await load(`Order,Item,Quantity,Warehouse\n${order.number},DESK,100,MAIN\n${order.number},DESK,15,MAIN\n`);
  // ⚠ The platform runs the hook for every row before it saves the first, so the second does not know what the first asks for, and finds the same one.
  expect((await linesOf(order.id)).map(({ from }) => from)).toEqual([ba.lines[0], ba.lines[0]]);
  expect(await room.act('sales', 'confirm', order)).toMatchObject({ ok: false, message: expect.stringContaining(`Line 1, 2: ${ba.number} has 100 DESK left of the 100 agreed, and the order would take 115 more.`) });
});
it('a line that was there counts for the lines of a file', async () => {
  const ba = await room.ba();
  const order = await room.typed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 100, warehouse: 'MAIN' }] });
  await load(`Order,Item,Quantity,Warehouse\n${order.number},DESK,5,MAIN\n`);
  expect(await linesOf(order.id)).toEqual([{ price: 90, discount: 0, amount: 9000, from: ba.lines[0] }, { price: 120, discount: 0, amount: 600, from: null }]);
});
// The platform saves the lines that a file changes before it runs the hook of its new ones, whatever their order in the file, so the new line finds the 100 free.
it.todo('EX-07-185 one import changes a line and brings another: waits for the design, see #762');
