import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runCompany } from '../../fixtures/stock-company';
import { loadOrders, loadVolume } from '../../fixtures/volume';
import { startApp, type Answer, type RunningApp, type User } from '../../kit/app';

const BATCHES = 10;
const ROUNDS = 3;

// How long the buttons of orders, deliveries, receipts and issues take on the loaded ledger with 100,000 order lines, of which 5,000 wait. The numbers are
// printed; what is checked are the targets of docs/stages/02/design.md. The job of rule 43 is measured in share-out.test.ts.
describe('orders at 1,000,000 ledger rows and 100,000 order lines', () => {
  let app: RunningApp;
  let company: Awaited<ReturnType<typeof runCompany>>;
  // V05001 to V09999 are of nobody's open order. Those from V08001 on are kept in batches.
  let next = 5001;
  let nextInBatches = 8001;

  beforeAll(async () => {
    app = await startApp('objectstack.config.ts');
    company = await runCompany(app);
    await loadVolume(app);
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
  const timed = async (press: () => Promise<Answer>) => {
    const start = performance.now();
    const answer = await press();
    const took = Math.round(performance.now() - start);
    expect(answer.ok, `${answer.code} ${answer.message}`).toBe(true);
    return { answer, took };
  };
  const inTime = (what: string, times: number[], target: number) => {
    console.log(`${what}: ${times.join(', ')} ms, target ${target}`);
    expect.soft([...times].sort((a, b) => a - b)[Math.floor(times.length / 2)], what).toBeLessThan(target);
  };
  /** Items that no other test takes, and every round finds them in a warehouse where it is the first. */
  const newItems = (lines: number, batches: boolean) => Array.from({ length: lines }, () => `volume-i${batches ? nextInBatches++ : next++}`);
  const warehouseOf = (round: number) => `volume-w${round + 1}`;
  const batchOf = (item: string, place: number, batches: boolean) => (batches ? { batch: `${item}-${(place % BATCHES) + 1}` } : {});

  const SIDES = {
    sales: { party: 'customer', of: () => company.customers.NORTH, by: 'sales', goods: 'erp_delivery', post: 'erp_post_delivery' },
    purchase: { party: 'supplier', of: () => company.suppliers.MILL, by: 'purchasing', goods: 'erp_purchase_receipt', post: 'erp_post_receipt' },
  } as const;
  /** Saves an order of 5 of each item, confirms it, and answers how long Confirm took and the lines. */
  const confirmed = async (side: keyof typeof SIDES, items: string[], warehouse: string) => {
    const { party, of, by } = SIDES[side];
    const [user, object] = [company.users[by], `erp_${side}_order`];
    const { id } = await user.create(object, { [party]: of(), currency: 'USD', warehouse });
    await importLines(user, `${object}_line`, items.map((item) => ({ [`${side}_order`]: id, item, warehouse, quantity: 5, unit: 'H87', price: 10 })));
    const { took } = await timed(() => user.action(object, `erp_confirm_${side}_order`, {}, id));
    const lines = await app.database.query<{ id: string; item: string; [field: string]: string }>(`select * from ${object}_line where ${side}_order = '${id}' order by line_number`);
    expect(lines).toHaveLength(items.length);
    return { took, lines };
  };
  /** Saves a delivery or a receipt of all of it, and answers how long Post took. */
  const posted = async (side: keyof typeof SIDES, lines: { id: string; item: string }[], warehouse: string, batches: boolean) => {
    const { party, of, goods, post } = SIDES[side];
    const { clerk } = company.users;
    const { id } = await clerk.create(goods, { [party]: of(), warehouse });
    await importLines(clerk, `${goods}_line`, lines.map((line, i) => ({ [goods.slice(4)]: id, order_line: line.id, quantity: 5, unit: 'H87', ...batchOf(line.item, i, batches) })));
    return (await timed(() => clerk.action(goods, post, {}, id))).took;
  };
  /** Saves an issue of 5 of each item, and answers how long Post took. */
  const issued = async (items: string[], from_warehouse: string, batches: boolean) => {
    const { clerk } = company.users;
    const { id } = await clerk.create('erp_stock_movement', { movement_type: 'issue', reason: 'own_use', from_warehouse });
    await importLines(clerk, 'erp_stock_movement_line', items.map((item, i) => ({ stock_movement: id, item, quantity: 5, unit: 'H87', ...batchOf(item, i, batches) })));
    return (await timed(() => clerk.action('erp_stock_movement', 'erp_post_movement', {}, id))).took;
  };

  const SIZES = [
    { lines: 20, batches: false, target: 1_000, issue: 1_000 },
    { lines: 100, batches: false, target: 4_000, issue: 4_000 },
    { lines: 500, batches: false, target: 15_000, issue: 6_000 },
    { lines: 500, batches: true, target: 15_000, issue: 9_000 },
  ];

  it.each(SIZES)('a sales order of $lines lines is confirmed, its items are issued beside it, and it is delivered; in batches: $batches', async ({ lines, batches, target, issue }) => {
    const items = newItems(lines, batches);
    const took = { confirm: [] as number[], issue: [] as number[], delivery: [] as number[] };
    for (let round = 0; round < ROUNDS; round++) {
      const warehouse = warehouseOf(round);
      const order = await confirmed('sales', items, warehouse);
      expect(new Set(order.lines.map(({ reserved_quantity }) => Number(reserved_quantity)))).toEqual(new Set([5]));
      took.confirm.push(order.took);
      took.issue.push(await issued(items, warehouse, batches));
      took.delivery.push(await posted('sales', order.lines, warehouse, batches));
    }
    const size = `${lines} lines${batches ? ' in batches' : ''}`;
    inTime(`Confirm a sales order, ${size}`, took.confirm, target);
    inTime(`Post an issue of what is reserved in part, ${size}`, took.issue, issue);
    inTime(`Post a delivery, ${size}`, took.delivery, target);
  }, 900_000);

  it.each(SIZES)('a purchase order of $lines lines is confirmed and received; in batches: $batches', async ({ lines, batches, target }) => {
    const items = newItems(lines, batches);
    const took = { confirm: [] as number[], receipt: [] as number[] };
    for (let round = 0; round < ROUNDS; round++) {
      const order = await confirmed('purchase', items, warehouseOf(round));
      took.confirm.push(order.took);
      took.receipt.push(await posted('purchase', order.lines, warehouseOf(round), batches));
    }
    const size = `${lines} lines${batches ? ' in batches' : ''}`;
    inTime(`Confirm a purchase order, ${size}`, took.confirm, target);
    inTime(`Post a receipt, ${size}`, took.receipt, target);
  }, 900_000);

  it.each(SIZES)('an issue of $lines lines of what nobody has ordered; in batches: $batches', async ({ lines, batches, issue }) => {
    const items = newItems(lines, batches);
    const times: number[] = [];
    for (let round = 0; round < ROUNDS; round++) times.push(await issued(items, warehouseOf(round), batches));
    inTime(`Post an issue of what nobody has ordered, ${lines} lines${batches ? ' in batches' : ''}`, times, issue);
  }, 900_000);

  // Nobody else touches these items in W5, where all of them are reserved.
  it('Reserved beyond Stock and Stock by Warehouse', async () => {
    const { sales } = company.users;
    await app.database.query(`update erp_stock_balance set on_hand = 90 where warehouse = 'volume-w5' and item in ('volume-i1', 'volume-i2', 'volume-i3')`);
    const took = { beyond: [] as number[], stock: [] as number[] };
    for (let round = 0; round < ROUNDS; round++) {
      const beyond = await timed(() => sales.action('erp_sales_order_line', 'erp_reserved_beyond_stock', {}));
      expect(beyond.answer.data.beyond).toEqual(['V00001', 'V00002', 'V00003'].map((item) => ({ item, warehouse: 'W5', usable: '90', reserved: '100', orders: ['VO00001'] })));
      took.beyond.push(beyond.took);
      const stock = await timed(() => sales.action('erp_item', 'erp_stock_by_warehouse', {}, 'volume-i1'));
      expect(stock.answer.data.stock).toHaveLength(7);
      took.stock.push(stock.took);
    }
    console.log(`Reserved beyond Stock, 5,000 places: ${took.beyond.join(', ')} ms; Stock by Warehouse: ${took.stock.join(', ')} ms`);
  });
});
