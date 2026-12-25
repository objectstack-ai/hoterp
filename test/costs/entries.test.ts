import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openCosts, type Costsroom } from './costs-office';

/** What a cost entry says before anybody posts it: rule 8, and the goods of rules 75 and 76 of docs/stages/03/design.md. */
describe('A draft cost entry', () => {
  let room: Costsroom;
  beforeAll(async () => {
    room = await openCosts();
    await room.currency('USD');
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  const entry = async (values: Record<string, unknown> = { amount: 50 }) => (await room.create('accountsManager', 'erp_cost_entry', values)).id as string;
  const add = (cost_entry: string | null, values: Record<string, unknown>) => room.call('accountsManager', 'POST', '/data/erp_cost_entry_line', { ...(cost_entry && { cost_entry }), ...values });
  const linesOf = async (id: string) =>
    (await room.rows('erp_cost_entry_line', { cost_entry: id })).sort((a, b) => a.line_number - b.line_number).map(({ line_number, item }) => [line_number, room.codeOf(item)]);
  /** The lines of a receipt for an order and of a movement, of DESK and SCREW. */
  const goods = async () => {
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: 100 }] });
    const receipt = await room.received({ with: 'MILL', lines: [{ for: order.lines[0], quantity: 10 }] });
    const plain = await room.receive('MAIN', [{ item: 'SCREW', quantity: 100, unit_cost: 1 }]);
    const [{ id }] = await room.rows('erp_stock_movement_line', { stock_movement: plain.id });
    return { receipt_line: receipt.lines[0], movement_line: id };
  };

  it('numbers its lines, each with the item of the goods it names', async () => {
    const { receipt_line, movement_line } = await goods();
    const id = await entry();
    expect((await room.rows('erp_cost_entry', { id }))[0]).toMatchObject({ entry_number: expect.stringMatching(/^CE-\d{6}$/), status: 'draft', kind: 'added_cost', spread: 'by_value' });
    const first = await add(id, { receipt_line });
    expect(first).toMatchObject({ ok: true });
    expect(await add(id, { movement_line })).toMatchObject({ ok: true });
    expect(await linesOf(id)).toEqual([[1, 'DESK'], [2, 'SCREW']]);
    // A line that names other goods is about their item, and one that is deleted leaves its number unused.
    const [line] = (await room.rows('erp_cost_entry_line', { cost_entry: id })).filter(({ line_number }) => line_number === 1);
    expect(await room.call('accountsManager', 'PATCH', `/data/erp_cost_entry_line/${line.id}`, { receipt_line: null, movement_line })).toMatchObject({ ok: true });
    expect(await room.call('accountsManager', 'DELETE', `/data/erp_cost_entry_line/${line.id}`)).toMatchObject({ ok: true });
    expect(await add(id, { receipt_line })).toMatchObject({ ok: true });
    expect(await linesOf(id)).toEqual([[2, 'SCREW'], [3, 'DESK']]);
  });

  it('keeps its lines, and nothing changes once it is posted', async () => {
    const { receipt_line } = await goods();
    const [id, other] = [await entry(), await entry()];
    expect(await add(null, { receipt_line })).toMatchObject({ ok: false, status: 400 });
    await add(id, { receipt_line });
    const [{ id: line }] = await room.rows('erp_cost_entry_line', { cost_entry: id });
    const change = (path: string, values?: object) => room.call('accountsManager', values ? 'PATCH' : 'DELETE', `/data/${path}`, values as never);
    expect(await change(`erp_cost_entry_line/${line}`, { cost_entry: other })).toMatchObject({ ok: false, status: 409, message: 'A line does not move to another cost entry. Delete it here and add it there.' });
    await room.write('erp_cost_entry', { id, status: 'posted' });
    for (const answer of [await add(id, { receipt_line }), await change(`erp_cost_entry_line/${line}`, { unit_cost: 1 }), await change(`erp_cost_entry_line/${line}`), await change(`erp_cost_entry/${id}`, { amount: 60 }), await change(`erp_cost_entry/${id}`)])
      expect(answer).toMatchObject({ ok: false, status: 409 });
    expect(await linesOf(id)).toEqual([[1, 'DESK']]);
    // A draft goes with its lines.
    await add(other, { receipt_line });
    expect(await change(`erp_cost_entry/${other}`)).toMatchObject({ ok: true });
    expect(await linesOf(other)).toEqual([]);
  });
});
