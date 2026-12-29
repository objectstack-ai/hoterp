import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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
describe('a file that also changes lines', () => {
  /** Line 1, which is saved and has all 100, becomes SCREW. */
  const changed = { line_number: 1, item: 'SCREW' };
  const added = { line_number: 2, item: 'DESK', quantity: 5, warehouse: 'MAIN' };
  /** What the lines cost after a file with these rows, by their numbers. */
  const after = async (rows: { line_number: number; item: string; quantity?: number; warehouse?: string }[], saved = 100) => {
    const ba = await room.ba();
    const { id } = await room.typed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: saved, warehouse: 'MAIN' }] });
    const answer = await room.call('sales', 'POST', '/data/erp_sales_order_line/import', {
      format: 'json', writeMode: 'upsert', matchFields: ['sales_order', 'line_number'],
      rows: rows.map(({ item, warehouse, ...row }) => ({ ...row, sales_order: id, item: room.idOf(item), ...(warehouse ? { warehouse: room.idOf(warehouse) } : {}) })),
    });
    expect(answer).toMatchObject({ ok: true, data: { errors: 0 } });
    const lines = (await room.rows('erp_sales_order_line', { sales_order: id })).sort((a, b) => a.line_number - b.line_number);
    return { ba: ba.lines[0], line: async (number: number) => room.costs('sales', lines[number - 1].id) };
  };
  const NONE = { price: 120, discount: 0, amount: 600, from: null };

  it.each([['changes the line first', [changed, added]], ['brings the new line first', [added, changed]]])('EX-07-186 it %s', async (_, rows) => {
    const { ba, line } = await after(rows);
    expect(await line(1)).toMatchObject({ from: null });
    expect(await line(2)).toEqual({ price: 90, discount: 0, amount: 450, from: ba });
  });
  it('EX-07-186 it brings only the new line', async () => {
    expect(await (await after([added])).line(2)).toEqual(NONE);
  });

  // Rule 324: an import saves 200 rows together.
  const between = Array.from({ length: 199 }, (_, i) => ({ line_number: i + 3, item: 'SCREW', quantity: 1, warehouse: 'MAIN' }));
  it('a change that stands 200 rows later is not seen', async () => {
    const { line } = await after([added, ...between, changed]);
    expect(await line(1)).toMatchObject({ from: null });
    expect(await line(2)).toEqual(NONE);
  });
  it('a new line that stands 200 rows before counts as saved', async () => {
    const { ba, line } = await after([{ ...added, quantity: 100 }, ...between, { ...added, line_number: 202 }], 0);
    expect(await line(2)).toMatchObject({ from: ba });
    expect(await line(202)).toEqual(NONE);
  });
});
