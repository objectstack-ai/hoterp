import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UNITS } from '../fixtures/stock-company';
import { openStockroom } from '../movements/stockroom';
import { countroom } from './countroom';

describe('Counting a warehouse with more than 500 combinations', () => {
  let room: Awaited<ReturnType<typeof openStockroom>>;
  beforeAll(async () => {
    room = await openStockroom();
  });
  afterAll(() => room?.close());

  it('EX-01-36 Five hundred lines', async () => {
    const counts = countroom(room);
    // Two items by turns, so that they were not received in the order in which they must be loaded.
    const foam = { code: 'FOAM', name: 'Foam', base_unit: UNITS.kilogram, decimals: 0, batch_tracked: true };
    const items = [(await room.create('masterData', 'erp_item', foam)).id, room.idOf('GLUE')];
    const batches = Array.from({ length: 750 }, (_, i) => ({ item: items[i % 2], batch_number: `B${String((i * 7) % 750).padStart(3, '0')}` }));
    const saved = await room.stack.seed('erp_batch', batches);
    for (const part of [saved.slice(0, 500), saved.slice(500)]) {
      const { id } = await room.draft({ type: 'receipt', to: 'MAIN', lines: [] });
      const rows = part.map(({ id: batch, item }) => ({ stock_movement: id, item, batch, quantity: 1 }));
      const imported = await room.call('clerk', 'POST', '/data/erp_stock_movement_line/import', { format: 'json', writeMode: 'insert', rows });
      expect(imported.data.errors).toBeFalsy();
      expect(await room.post(id)).toMatchObject({ ok: true });
    }

    const [first, second] = [await counts.loaded(), await counts.loaded()];
    const linesOf = async (count: string) => (await counts.linesOf(count)).sort((a, b) => a.line_number - b.line_number);
    const [lines, rest] = [await linesOf(first.id), await linesOf(second.id)];
    expect([lines.length, rest.length]).toEqual([500, 250]);
    for (const loaded of [lines, rest]) expect(loaded.map((line) => line.line_number)).toEqual(loaded.map((_, i) => i + 1));
    // By item code, and then by batch number.
    const numbers = new Map(saved.map(({ id, batch_number }) => [id, batch_number]));
    const names = [...lines, ...rest].map((line) => `${line.item === items[0] ? 'FOAM' : 'GLUE'} ${numbers.get(line.batch)}`);
    expect(names).toEqual([...new Set(names)].sort());
    expect(names).toHaveLength(750);

    expect(await counts.load(first.id)).toMatchObject({
      code: 'COUNT_IS_FULL', message: `${first.number} already has 500 lines. Load the rest into another count.`,
    });
    expect(await counts.load(second.id)).toMatchObject({ code: 'NOTHING_TO_LOAD' });
  }, 180_000);
});
