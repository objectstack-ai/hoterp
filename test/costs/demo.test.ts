import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../../objectstack.config';
import { AccountsHome } from '../../src/dashboards/accounts-home.dashboard';
import { day } from '../fixtures/stock-company';
import { openCosting, type Costingroom } from './costing-room';

/** The cost entries of Maple Lane Furniture are data. Here it is seen that they are what the buttons write, and that its costs are worked out from them. */
describe('The costs of the demo company', () => {
  const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
  let room: Costingroom;
  beforeAll(async () => {
    room = await openCosting({ data: [staff, ...config.data!] });
    for (const { id, code } of await room.rows('erp_item')) room.know(code, id);
  });
  afterAll(() => room?.close());
  const linesOf = async (cost_entry: string) => (await room.rows('erp_cost_entry_line', { cost_entry })).sort((a, b) => a.line_number - b.line_number);

  it('are there for everything that came in, but for what came in without one before the draft is posted', async () => {
    // They are saved with the closed month, so the job has nothing to do.
    const saved = async () => [(await room.rows('erp_value_ledger')).length, ...(await room.rows('erp_item_cost')).map(({ item, value, valued_through }) => `${room.codeOf(item)} ${value} ${valued_through}`).sort()];
    const before = await saved();
    expect(await room.run()).toBeUndefined();
    expect(await saved()).toEqual(before);
    await room.valuesAddUp();
    const costs = await room.itemCosts();
    const moved = new Set((await room.rows('erp_stock_ledger')).map(({ item }) => room.codeOf(item)));
    expect([...costs.keys()].sort()).toEqual([...moved].sort());
    expect([...costs].filter(([, { cost_missing }]) => cost_missing).map(([code]) => code).sort()).toMatchInlineSnapshot(`
      [
        "CHR-OAK",
        "DSK-120",
        "DSK-140",
        "DSK-160",
        "DSK-180",
        "OIL-MPL",
        "TBL-180",
        "TOP-180",
      ]
    `);
    // The overview of Accounts counts them.
    const { dataset, values, filter } = AccountsHome.widgets.find(({ id }) => id === 'costs_missing')!;
    const counted = await room.call('accounts', 'POST', '/analytics/dataset/query', { datasetName: dataset, selection: { dimensions: [], measures: values, runtimeFilter: filter } });
    expect(Number(counted.data.rows[0][values![0]])).toBe([...costs.values()].filter(({ cost_missing }) => cost_missing).length);
    // What the bills earned, by item. The lines without a figure are left out of the reports.
    const earned = new Map<string, unknown[]>();
    for (const { item, margin } of await room.rows('erp_sales_margin')) earned.set(room.codeOf(item) ?? '-', [...(earned.get(room.codeOf(item) ?? '-') ?? []), margin == null ? null : Number(margin)]);
    expect(Object.fromEntries([...earned].sort())).toMatchInlineSnapshot(`
      {
        "-": [
          45,
        ],
        "CAB-2D": [
          372,
        ],
        "CHR-OAK": [
          null,
          null,
          null,
          null,
          null,
        ],
        "CHR-UPH": [
          292,
          438,
          292,
        ],
        "DSK-120": [
          null,
          null,
          null,
        ],
        "DSK-160": [
          null,
          null,
        ],
        "SHF-5": [
          308,
          79.11,
          462,
        ],
        "SRV-ASM": [
          145,
        ],
        "SRV-DLV": [
          65,
          65,
        ],
        "TBL-180": [
          null,
          null,
        ],
      }
    `);
    expect([...costs.values()].every(({ valued_through, value }) => valued_through && Number(value) >= 0)).toBe(true);
  });

  it('has the shares that Post writes, and drafts that can be posted', async () => {
    // Its first month is closed, and some of the entries belong to it.
    expect(await room.call('accountsManager', 'POST', '/actions/erp_accounts_closing/erp_close_accounts', { params: { closed_through: day(-61) } })).toMatchObject({ ok: true });
    const all = await room.rows('erp_cost_entry');
    expect(all.map(({ status }) => status).sort()).toEqual(['draft', 'draft', 'posted', 'posted', 'posted', 'posted']);
    // To goods that all went back nothing can be added again.
    const gone = new Set((await room.rows('erp_cost_entry_line', { goods_gone: true })).map(({ cost_entry }) => cost_entry));
    const entries = all.filter(({ id }) => !gone.has(id));
    expect(entries).toHaveLength(5);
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
    // Now that the draft is posted, every bill has one.
    expect([...new Set((await room.rows('erp_sales_margin', { cost_missing: true })).map(({ item }) => room.codeOf(item)))].sort()).toEqual([]);
  });
});
