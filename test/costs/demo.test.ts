import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../../objectstack.config';
import { openCosting, type Costingroom } from './costing-room';

/** The cost entries of Maple Lane Furniture are data. Here it is seen that they are what the buttons write, and that its costs are worked out from them once it has a currency. */
describe('The costs of the demo company', () => {
  const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
  let room: Costingroom;
  beforeAll(async () => {
    room = await openCosting({ data: [staff, ...config.data!] });
    for (const { id, code } of await room.rows('erp_item')) room.know(code, id);
  });
  afterAll(() => room?.close());
  const linesOf = async (cost_entry: string) => (await room.rows('erp_cost_entry_line', { cost_entry })).sort((a, b) => a.line_number - b.line_number);

  it('has none while no currency is chosen, and then everything that came in has one, but for what the workshop made', async () => {
    expect(await room.run()).toBeUndefined();
    expect(await room.rows('erp_value_ledger')).toEqual([]);
    await room.currency('USD');
    expect(await room.run()).toBeUndefined();
    await room.valuesAddUp();
    const costs = await room.itemCosts();
    const moved = new Set((await room.rows('erp_stock_ledger')).map(({ item }) => room.codeOf(item)));
    expect([...costs.keys()].sort()).toEqual([...moved].sort());
    expect([...costs].filter(([, { cost_missing }]) => cost_missing).map(([code]) => code).sort()).toMatchInlineSnapshot(`
      [
        "CAB-2D",
        "CHR-OAK",
        "CHR-UPH",
        "DSK-120",
        "DSK-160",
        "DSK-180",
        "OIL-MPL",
        "SHF-5",
        "TBL-180",
        "TOP-180",
      ]
    `);
    expect([...costs.values()].every(({ valued_through, value }) => valued_through && Number(value) >= 0)).toBe(true);
  });

  it('has the shares that Post writes, and drafts that can be posted', async () => {
    const entries = await room.rows('erp_cost_entry');
    expect(entries.map(({ status }) => status).sort()).toEqual(['draft', 'draft', 'posted', 'posted']);
    for (const { id, kind, status, amount, spread, entry_date, last_line_number } of entries) {
      const lines = await linesOf(id);
      expect(lines.map(({ line_number }) => line_number), id).toEqual(lines.map((_, i) => i + 1));
      expect(last_line_number, id).toBe(lines.length);
      const again = status === 'draft' ? { id } : await room.entered(
        { kind, entry_date: String(entry_date).slice(0, 10), ...(kind === 'added_cost' && { amount: Number(amount), spread }) },
        lines.map(({ receipt_line, movement_line, unit_cost }) => ({ ...(receipt_line && { receipt_line }), ...(movement_line && { movement_line }), ...(unit_cost != null && { unit_cost: Number(unit_cost) }) })),
      );
      expect(await room.postEntry(again, 'accountsManager')).toMatchObject({ ok: true });
      const written = await linesOf(again.id);
      expect(written.map(({ item, share }) => [item, share]), id).toEqual(lines.map(({ item, share }) => [item, status === 'draft' ? (kind === 'added_cost' ? expect.anything() : null) : share]));
      if (again.id !== id) expect(await room.reverseEntry(again)).toMatchObject({ ok: true });
    }
    expect(await room.run()).toBeUndefined();
    await room.valuesAddUp();
  });
});
