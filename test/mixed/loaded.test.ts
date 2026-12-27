import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import config from '../../objectstack.config';
import { countroom } from '../counts/countroom';
import { day } from '../fixtures/stock-company';
import { openStockroom } from '../movements/stockroom';

// Not in demo.test.ts, which saves this company: after two months of story in the same process the company takes twice as long to load.
const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };

describe('The demo company as a development server loads it', () => {
  let room: Awaited<ReturnType<typeof openStockroom>>;
  const rowsOf = (object: string) => room.rows(object);
  beforeAll(async () => {
    vi.stubEnv('OS_AUTOMATION_SCHEDULED_WORK_ENABLED', 'true'); // the hourly check runs only then
    // The demo company chooses its currency by a record of its own (src/data/money/master-data.ts). Here everything is loaded before the platform reads settings from the database; a development server
    // loads bills after that. PLATFORM-CANDIDATE: a seed should be able to rely on a setting that a seed before it has written.
    vi.stubEnv('OS_LOCALIZATION_CURRENCY', 'USD');
    room = await openStockroom({ ...config, data: [staff, ...config.data!] } as typeof config);
    for (const [object, code] of [['erp_item', 'code'], ['erp_warehouse', 'code'], ['erp_batch', 'batch_number']]) for (const row of await rowsOf(object)) room.know(row[code], row.id);
  });
  afterAll(async () => {
    await room?.close();
    vi.unstubAllEnvs();
  });

  it('has every record, and nothing in it is without what it names', async () => {
    const records: Record<string, number> = {};
    for (const { object, records: { length } } of config.data!) records[object] = (records[object] ?? 0) + length;
    // These have one row. The demo company brings its own before the empty one that every installation gets.
    for (const object of ['erp_settings', 'erp_plan']) records[object] = 1;
    // What openStockroom adds for the worked examples, the steps that the hook of a new job copies from its plan (src/data/maintenance/jobs.ts), and the position that
    // the platform gives each of demoStaff.
    const others: Record<string, number> = { sys_user_position: config.demoStaff!.length, erp_item: 10, erp_item_unit: 4, erp_warehouse: 2, erp_customer: 2, erp_supplier: 2, erp_maintenance_job_step: 19 };
    for (const [object, count] of Object.entries(records)) expect([object, (await rowsOf(object)).length]).toEqual([object, count + (others[object] ?? 0)]);
    const tracked = new Set((await rowsOf('erp_item')).filter((item) => item.batch_tracked).map(({ id }) => id));
    // The one balance row without batch that an item kept in batches may have is its lock, at zero: `Lock` in src/posting/posting.ts.
    const isLock = (object: string, { item, batch, on_hand }: Record<string, any>) => object === 'erp_stock_balance' && tracked.has(item) && batch == null && Number(on_hand) === 0;
    for (const object of ['erp_stock_ledger', 'erp_stock_balance', 'erp_stock_movement_line'])
      expect((await rowsOf(object)).filter((row) => tracked.has(row.item) !== (row.batch != null) && !isLock(object, row)), object).toEqual([]);
  });

  it('holds what its ledger adds up to, and was never below zero at the end of a day', async () => {
    await room.addsUp();
    const ledger = (await room.ledger()).map((row) => ({ ...row, day: String(row.ledger_date).slice(0, 10) }) as Record<string, any>);
    const days = [...new Set(ledger.map((row) => row.day))].sort();
    expect([days[0], days.at(-1)]).toEqual([day(-60), day(-1)]);
    const held = new Map<string, number>();
    for (const today of days) {
      for (const row of ledger.filter((row) => row.day === today)) {
        const place = [row.item, row.batch, row.warehouse].join(' ');
        held.set(place, Math.round(((held.get(place) ?? 0) + row.quantity) * 1e5) / 1e5);
      }
      expect([...held].filter(([, quantity]) => quantity < 0), today).toEqual([]);
    }
  });

  it('shows a reversal, a posted count, a batch that expires within 30 days and three items that run low', async () => {
    const reversals = (await rowsOf('erp_stock_movement')).filter(({ reverses }) => reverses);
    expect(reversals).toHaveLength(1);
    expect(await room.status(reversals[0].reverses)).toBe('reversed');
    expect((await rowsOf('erp_stock_count')).map(({ status }) => status).sort()).toEqual(['draft', 'posted']);
    const soon = (await rowsOf('erp_batch')).filter(({ expires_on }) => String(expires_on) >= day() && String(expires_on) <= day(30));
    expect(soon.map(({ batch_number }) => batch_number)).toEqual(['HW-3310']);

    await room.stack.kernel.getService<any>('job').trigger('erp_check_reorder_levels');
    const low = (await rowsOf('erp_reorder_level')).filter(({ is_low }) => is_low);
    // 4 upholstered chairs are there and a hotel waits for 12. A purchase request asks for the 8 that are missing and ten are being made, and 10 more reach the target of 20.
    // The work orders also need 91.35 metres of the oak edging of which 169.32 are there, and all of the 26 cartons for desks.
    const found = low.map(({ item, usable_quantity, projected_quantity, suggested_quantity }) => [room.codeOf(item), usable_quantity, projected_quantity, suggested_quantity]);
    expect(found.sort()).toEqual([['CHR-UPH', 4, 10, 10], ['EDG-OAK-22', 169.32, 77.97, 222.03], ['PCK-DESK', 26, 0, 60]]);
  });

  it('leaves a count of the shop that can be posted, also after its drafts', async () => {
    const drafts = (await rowsOf('erp_stock_movement')).filter(({ status }) => status === 'draft').sort((a, b) => (a.movement_number < b.movement_number ? -1 : 1));
    for (const { id, movement_number } of drafts) expect(await room.post(id), movement_number).toMatchObject({ ok: true });
    const [{ id }] = await room.rows('erp_stock_count', { status: 'draft' });
    const counting = countroom(room);
    // Everything in the shop is on it already.
    expect(await counting.load(id)).toMatchObject({ code: 'NOTHING_TO_LOAD' });
    const oak = async () => (await room.onHand())['CHR-OAK STORE'];
    expect(await oak()).toBe(17); // 15, 10 more from the workshop, 8 to the café
    expect(await counting.postCount(id)).toMatchObject({ ok: true });
    expect(await counting.corrections(id)).toEqual({ 'CHR-OAK': -1 }); // 14 were counted where the system held 15
    expect(await oak()).toBe(16);
    await room.addsUp();
  });

  it('has what its customers owe: the entries add up to what is open, too much was paid once, a deposit waits for its bill, and one is to give back', async () => {
    const [items, entries] = [await rowsOf('erp_receivable'), await rowsOf('erp_receivable_entry')];
    const cents = (amounts: unknown[]) => Math.round(amounts.reduce((sum: number, amount) => sum + Number(amount) * 100, 0)) || 0;
    for (const { id, open_amount, source_document_number } of items)
      expect(cents(entries.filter(({ receivable }) => receivable === id).map(({ amount }) => amount)), source_document_number).toBe(cents([open_amount]));
    const below = items.filter(({ open_amount }) => Number(open_amount) < 0).map(({ kind, open_amount }) => [kind, Number(open_amount)]);
    expect(below.sort()).toEqual([['deposit', -500], ['deposit', -749], ['payment', -8]]); // the price of a table that was no longer needed
    // The dentist paid 1,814.72 for the whole order. The goods were 1,661.02 of it and the assembly 153.70.
    const [deposit] = items.filter(({ amount }) => Number(amount) === -1814.72);
    expect(entries.filter(({ receivable, kind }) => receivable === deposit.id && kind === 'matched').map(({ amount }) => Number(amount)).sort()).toEqual([153.7, 1661.02]);
  });
});
