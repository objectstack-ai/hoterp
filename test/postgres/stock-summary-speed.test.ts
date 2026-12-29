import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { summaries, type Period } from '../enquiries/summary-room';
import { runCosts } from '../costs/costs-office';
import { day } from '../fixtures/stock-company';
import { loadVolume } from '../fixtures/volume';
import { onThisMachine } from '../kit/in-time';

const ITEMS = 10_000;
/** Of the 1,000 items `V00001` to `V01000`. */
const GROUP = 'volume-g1';

/** *Speed the part is held to* of part 7A in docs/stages/07/design.md: 1,000,000 rows in each ledger and 10,000 items, and each page has its lines within 3 seconds. The browser is not in it.
 *
 * ⚠ *At Cost* is over it: 3 to 4 seconds on a machine with four cores, sometimes just within it. About 1.3 of them are the totals, which are read from the ledger once more. */
describe('The stock summary with a million rows in each ledger', () => {
  let room: Awaited<ReturnType<typeof runCosts>>;
  let pages: ReturnType<typeof summaries>;
  /** The last thirty days, in which each item and warehouse had some of its twenty rows. */
  const month: Period = [day(-30), day(-1)];
  beforeAll(async () => {
    room = await runCosts('test/trials/costs/no-costing.config.ts');
    pages = summaries(room);
    await loadVolume(room.app, ITEMS);
    const stamp = 'organization_id, created_by, updated_by';
    const { query } = room.app.database;
    // One row of value for each row of the ledger, at 2.00.
    await query(`
      insert into erp_value_ledger (id, ${stamp}, value_date, ledger_date, item, stock_ledger, quantity, unit, amount, kind, expected, source_object, source_record, source_line, source_line_number, source_document_number, posted_at, __search)
        select 'volume-v-' || id, ${stamp}, ledger_date, ledger_date, item, id, quantity, unit, quantity * 2, case when quantity < 0 then 'average' else 'price' end, false,
          source_object, source_record, source_line, source_line_number, source_document_number, posted_at, '' from erp_stock_ledger where id like 'volume-l%'`);
    await query(`insert into erp_item_group (id, ${stamp}, name) select '${GROUP}', ${stamp}, 'A tenth of it' from erp_warehouse where id = 'volume-w1'`);
    await query(`update erp_item set item_group = '${GROUP}' where id like 'volume-i%' and code <= 'V01000'`);
    // Every fifth item of the group is kept by batch, one for each warehouse.
    await query(`insert into erp_batch (id, ${stamp}, item, batch_number)
      select 'volume-t' || i || '-' || w, ${stamp}, 'volume-i' || i, 'T' || i || '-' || w from erp_warehouse, generate_series(5, 1000, 5) i, generate_series(1, 5) w where erp_warehouse.id = 'volume-w1'`);
    await query(`update erp_stock_ledger set batch = 'volume-t' || substr(item, 9) || '-' || substr(warehouse, 9) where id like 'volume-l%' and substr(item, 9)::int <= 1000 and substr(item, 9)::int % 5 = 0`);
    await query('analyze');
  }, 300_000);
  afterAll(() => room?.close());

  const group = { 'item.item_group': { $in: [GROUP] } };
  it.each([
    ['summary', 'everything', undefined, ITEMS, 500],
    ['warehouse', 'one warehouse', { warehouse: { $in: ['volume-w1'] } }, ITEMS, 100],
    ['warehouse', 'one group', group, 5_000, 100],
    ['batch', 'one group', group, 1_000, 100],
    ['cost', 'everything', undefined, ITEMS, 500],
  ] as const)('%s, %s', async (page, _what, narrowed, lines, at_end) => {
    const start = performance.now();
    const answer = await pages.ask(page, month, room.users.manager, narrowed);
    const took = performance.now() - start;
    expect(answer.ok, answer.message).toBe(true);
    const { rows, totals } = answer.data;
    expect(rows).toHaveLength(lines);
    const all = await pages.answered(page, [null, day()], room.users.manager, narrowed);
    expect(new Set(all.rows.map((row: Record<string, unknown>) => Number(row[page === 'cost' ? 'quantity_at_end' : 'at_end'])))).toEqual(new Set([at_end]));
    if (page === 'cost') expect(Number(totals[0].rows[0].value_at_end)).toBeGreaterThan(0);
    expect(took).toBeLessThan(onThisMachine(3_000));
  });
});
