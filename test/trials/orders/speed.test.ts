import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runCompany } from '../../fixtures/stock-company';
import { loadOrders, loadVolume } from '../../fixtures/volume';
import { startApp, type RunningApp, type User } from '../../kit/app';

const BATCHES = 10;

// How long the writes of confirming, delivering and sharing out take on the loaded ledger with 100,000 order lines, of which 5,000 wait, and what the check of rule 42
// and the lock of what is kept in batches add to a posting of stage 1. Measured with the probes. The targets are those of docs/stages/02/design.md.
describe('orders at 1,000,000 ledger rows and 100,000 order lines', () => {
  let app: RunningApp;
  let users: Awaited<ReturnType<typeof runCompany>>['users'];
  let volume: Awaited<ReturnType<typeof loadVolume>>;
  // V05001 to V09999 are of nobody's open order. Those from V08001 on are kept in batches.
  let next = 5001;
  let nextInBatches = 8001;

  beforeAll(async () => {
    app = await startApp('test/trials/orders/objectstack.config.ts');
    ({ users } = await runCompany(app));
    volume = await loadVolume(app);
    await loadOrders(app);
    // Ten batches of 10 in every warehouse, and the ledger's rows are of the first.
    await app.database.query(`
      create temporary table batched as select id, organization_id, created_by, updated_by from erp_item where code between 'V08001' and 'V09999';
      update erp_item set batch_tracked = true where id in (select id from batched);
      insert into erp_batch (id, organization_id, created_by, updated_by, item, batch_number, expires_on)
        select i.id || '-' || n, i.organization_id, i.created_by, i.updated_by, i.id, 'B' || n, current_date + 30 from batched i, generate_series(1, ${BATCHES}) n;
      update erp_stock_ledger set batch = item || '-1' where item in (select id from batched);
      insert into erp_stock_balance (id, organization_id, created_by, updated_by, item, warehouse, batch, batch_key, on_hand, unit)
        select b.id || '-' || n, b.organization_id, b.created_by, b.updated_by, item, warehouse, item || '-' || n, item || '-' || n, 10, unit
        from erp_stock_balance b, generate_series(1, ${BATCHES}) n where item in (select id from batched) and batch is null;
      delete from erp_stock_balance where item in (select id from batched) and batch is null;
      analyze`);
  }, 400_000);
  afterAll(() => app?.stop());

  const importLines = async (by: User, object: string, rows: object[]) => {
    for (let i = 0; i < rows.length; i += 250) {
      const answer = await by.call('POST', `/data/${object}/import`, { format: 'json', writeMode: 'insert', rows: rows.slice(i, i + 250) });
      expect(answer.data?.errors, JSON.stringify(answer).slice(0, 500)).toBeFalsy();
      expect(answer.ok).toBe(true);
    }
  };
  const items = (lines: number, batches: boolean) => Array.from({ length: lines }, () => volume.item(`V${batches ? nextInBatches++ : next++}`));
  const W1 = 'volume-w1';
  const measure = async (what: string, target: number, rounds: number, prepare: () => Promise<{ by: User; object: string; action: string; id: string }>) => {
    const times: number[] = [];
    for (let round = 0; round < rounds; round++) {
      const { by, object, action, id } = await prepare();
      const start = performance.now();
      const answer = await by.action(object, action, {}, id);
      times.push(Math.round(performance.now() - start));
      expect(answer.ok, `${answer.code} ${answer.message}`).toBe(true);
    }
    console.log(`${what}: ${times.join(', ')} ms`);
    expect(times.sort((a, b) => a - b)[Math.floor(rounds / 2)]).toBeLessThan(target);
  };
  const orderOf = async (of: string[]) => {
    const { id } = await users.sales.create('erp_sales_order', { customer: 'volume-c', currency: 'USD', warehouse: W1 });
    await importLines(users.sales, 'erp_sales_order_line', of.map((item) => ({ sales_order: id, item, warehouse: W1, quantity: 5, unit: 'H87', price: 10 })));
    return id;
  };
  const issueOf = async (of: string[], batches: boolean) => {
    const { id } = await users.clerk.create('erp_stock_movement', { movement_type: 'issue', reason: 'sale', from_warehouse: W1 });
    await importLines(users.clerk, 'erp_stock_movement_line', of.map((item, i) => ({ stock_movement: id, item, quantity: 5, unit: 'H87', ...(batches ? { batch: `${item}-${(i % BATCHES) + 1}` } : {}) })));
    return id;
  };

  it.each([
    { lines: 500, batches: false, check: false, target: 6_000 },
    { lines: 500, batches: false, check: true, target: 6_000 },
    { lines: 500, batches: true, check: false, target: 9_000 },
    { lines: 500, batches: true, check: true, target: 9_000 },
  ])('an issue of $lines lines, in batches: $batches, with the check of rule 42: $check', ({ lines, batches, check, target }) =>
    measure(`issue, ${lines} lines${batches ? ' in batches' : ''}${check ? ', with rule 42' : ''}`, target, 1, async () => ({
      by: users.clerk, object: 'erp_stock_movement', action: check ? 'probe_post_movement' : 'erp_post_movement', id: await issueOf(items(lines, batches), batches),
    })), 300_000);

  it.each([
    { lines: 20, batches: false, target: 1_000 },
    { lines: 100, batches: false, target: 4_000 },
    { lines: 500, batches: false, target: 15_000 },
    { lines: 500, batches: true, target: 15_000 },
  ])('an order of $lines lines is confirmed and delivered, in batches: $batches, within $target ms each', async ({ lines, batches, target }) => {
    const of = items(lines, batches);
    const order = await orderOf(of);
    await measure(`confirm, ${lines} lines${batches ? ' in batches' : ''}`, target, 1, async () => ({ by: users.sales, object: 'erp_sales_order', action: 'probe_confirm', id: order }));
    const ordered = await app.database.query<{ id: string; item: string; reserved_quantity: string }>(`select id, item, reserved_quantity from erp_sales_order_line where sales_order = '${order}' order by line_number`);
    expect(new Set(ordered.map((line) => Number(line.reserved_quantity)))).toEqual(new Set([5]));
    const { id } = await users.clerk.create('erp_delivery', { customer: 'volume-c', warehouse: W1 });
    const start = performance.now();
    await importLines(users.clerk, 'erp_delivery_line', ordered.map((line, i) => ({ delivery: id, order_line: line.id, quantity: 5, unit: 'H87', ...(batches ? { batch: `${line.item}-${(i % BATCHES) + 1}` } : {}) })));
    console.log(`the lines of the delivery, imported: ${Math.round(performance.now() - start)} ms`);
    await measure(`post a delivery, ${lines} lines${batches ? ' in batches' : ''}`, target, 1, async () => ({ by: users.clerk, object: 'erp_delivery', action: 'probe_post_delivery', id }));
  }, 300_000);

  // Before the run of rule 43, which reserves what is added there.
  it('reserved beyond stock, and the stock of an item, worked out as they are opened', async () => {
    await app.database.query(`update erp_stock_balance set on_hand = 90 where warehouse = 'volume-w5' and item in ('volume-i1', 'volume-i2', 'volume-i3')`);
    for (let i = 0; i < 3; i++) {
      const start = performance.now();
      const beyond = await users.sales.action('erp_sales_order_line', 'probe_beyond_stock', {});
      const between = performance.now();
      const stock = await users.sales.action('erp_item', 'probe_item_stock', {}, 'volume-i1');
      console.log(`reserved beyond stock: ${Math.round(between - start)} ms, ${beyond.data?.beyond} of ${beyond.data?.places} places; an item: ${Math.round(performance.now() - between)} ms`);
      expect(beyond.data?.beyond, `${beyond.code} ${beyond.message}`).toBe(3);
      expect(stock.data?.stock, `${stock.code} ${stock.message}`).toHaveLength(7);
    }
    await app.database.query(`update erp_stock_balance set on_hand = 100 where warehouse = 'volume-w5' and item in ('volume-i1', 'volume-i2', 'volume-i3')`);
  });

  it('one run of rule 43 with 5,000 lines waiting', async () => {
    const run = async (what: string) => {
      const start = performance.now();
      const answer = await users.sales.action('erp_sales_order', 'probe_share_out', {}, 'volume-o1');
      expect(answer.ok, `${answer.code} ${answer.message}`).toBe(true);
      const took = Math.round(performance.now() - start);
      console.log(`share out, ${what}: ${took} ms, ${JSON.stringify(answer.data)}`);
      return { took, ...answer.data };
    };
    expect(await run('nothing is free')).toMatchObject({ waiting: 5_000, served: 0 });
    await app.database.query(`update erp_stock_balance set on_hand = 150 where warehouse = 'volume-w5' and item in (select 'volume-i' || i from generate_series(1, 200) i)`);
    expect(await run('200 lines can be served')).toMatchObject({ served: 200 });
    await app.database.query(`update erp_stock_balance set on_hand = 150 where warehouse = 'volume-w5'`);
    const all = await run('all can be served');
    expect(all.took).toBeLessThan(25_000);
    expect((await run('the next run')).served).toBeGreaterThan(0);
  }, 300_000);
});
