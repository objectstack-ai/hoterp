import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PlanBooks } from '../oracle/planning';
import { randomBooks } from '../oracle/planning-story';
import { openPlanner, type Planner } from './planner';
import { expectSamePlan } from './written-plan';

/**
 * Random companies written into the database of the installed app, planned by its run, and the rows of its lists compared with what the second calculation makes of the same company
 * (test/oracle/README.md). test/planning/random.test.ts does it for the calculation alone, with many more. `BOOKS=200 FROM_SEED=1000` plans others.
 */
const FROM = Number(process.env.FROM_SEED ?? 1);
const BOOKS = Number(process.env.BOOKS ?? 24);

type Row = Record<string, any>;
const beneath = { context: { isSystem: true, skipTriggers: true, preserveAudit: true } };
const PIECE = 'H87';
describe('Random companies in the installed app', () => {
  let app: Planner;
  beforeAll(async () => {
    app = await openPlanner({}, { whole: true });
  });
  afterAll(() => app?.close());

  const write = async (object: string, rows: Row[]) => {
    for (let i = 0; i < rows.length; i += 100) await app.engine.insert(object, rows.slice(i, i + 100), beneath);
  };
  const seen = new Set<string>();
  /** The records of the company. Ids are the names of the second calculation, so that nothing has to be translated back but items and warehouses. */
  const enter = async (books: PlanBooks) => {
    const { idOf } = app;
    for (const { code } of books.warehouses) if (!seen.has(code) && code !== 'MAIN' && code !== 'SHOP') await app.newWarehouse(code);
    for (const { code, by, decimals } of books.items) if (!seen.has(code) && !(await app.rows('erp_item', { code })).length) await app.newItem(code, { get_it_by: by, decimals });
    for (const { code } of [...books.warehouses, ...books.items]) {
      if (!seen.has(code)) app.know(code, (await app.rows(books.items.some((item) => item.code === code) ? 'erp_item' : 'erp_warehouse', { code }))[0].id);
      seen.add(code);
    }
    const change = (object: string, code: string, values: Row) => app.engine.update(object, { id: idOf(code), ...values }, beneath);
    for (const { code, active, planned } of books.warehouses) {
      const how = typeof planned === 'object' ? 'with_another' : { 'with the main one': 'with_main', 'by itself': 'by_itself', 'not at all': 'not_at_all' }[planned];
      await change('erp_warehouse', code, { active, planned: how, planned_with: typeof planned === 'object' ? idOf(planned.with) : null });
    }
    for (const { code, decimals, active, planned, by, days, smallest, multiples, together } of books.items)
      await change('erp_item', code, {
        base_unit: PIECE, decimals, batch_tracked: true, active: active !== false, planned_by: planned === 'by level' ? 'level' : 'need', get_it_by: by, days_to_get_it: days ?? 0,
        smallest_order: smallest === undefined ? null : Number(smallest), in_multiples_of: multiples === undefined ? null : Number(multiples), days_together: together ?? 0,
      });
    const [{ id: settings }] = await app.rows('erp_settings');
    await app.write('erp_settings', settings, { main_warehouse: idOf(books.main!), too_early_days: books.tooEarly, less_needed_percent: Number(books.lessNeeded) });

    const place = ({ item, warehouse }: { item: string; warehouse: string }) => ({ item: idOf(item), warehouse: idOf(warehouse) });
    const units = { unit: PIECE, base_unit: PIECE };
    const materials = new Set(books.workOrders.flatMap(({ order, materials: list }) => list.map(({ line }) => `${order}/${line}`)));
    const madeFor = (one?: { document: string; line: number }) => {
      const id = one && `${one.document}/${one.line}`;
      return { sales_order_line: id && !materials.has(id) ? id : null, work_order_material: id && materials.has(id) ? id : null };
    };
    const once = <T extends Row>(rows: T[]) => [...new Map(rows.map((row) => [row.id, row])).values()];
    const entered = (day: string) => ({ created_at: `${day}T10:00:00.000Z` });

    await write('erp_sales_order', once(books.sales.map(({ order }) => ({ id: order, order_number: order, customer: idOf('NORTH'), currency: 'USD', status: 'confirmed', order_date: books.today }))));
    await write('erp_sales_order_line', books.sales.map(({ order, line, quantity, reserved, promised, wanted, ...at }) => ({
      id: `${order}/${line}`, sales_order: order, customer: idOf('NORTH'), line_number: line, ...place(at), ...units, quantity: 1000, base_quantity: 1000, open_quantity: Number(quantity), reserved_quantity: Number(reserved), promised_on: promised, wanted_on: wanted,
    })));
    await write('erp_work_order', books.workOrders.map(({ order, product, to, quantity, live, start, due, entered: day, for: one }) => ({
      id: order, order_number: order, product: idOf(product), product_warehouse: idOf(to), base_unit: PIECE, status: live ? 'released' : 'draft', first_released_at: live ? `${day}T11:00:00.000Z` : null,
      quantity: live ? 1000 : Number(quantity), open_quantity: live ? Number(quantity) : 0, start_on: start, due_on: due, ...entered(day), ...(one && !materials.has(`${one.document}/${one.line}`) ? madeFor(one) : {}),
    })));
    await write('erp_work_order_material', books.workOrders.flatMap(({ order, live, materials: list }) => list.map(({ line, quantity, reserved, ...at }) => ({
      id: `${order}/${line}`, work_order: order, line_number: line, ...place(at), item_code: at.item, base_unit: PIECE, base_quantity: 1, how_taken: 'by_hand',
      planned_quantity: live ? 1000 : Number(quantity), still_needed_quantity: live ? Number(quantity) : 0, reserved_quantity: Number(reserved ?? 0),
    }))));
    await write('erp_purchase_request', once(books.requests.map(({ request, submitted }) => ({ id: request, request_number: request, status: submitted ? 'submitted' : 'draft' }))));
    await write('erp_purchase_request_line', books.requests.map(({ request, line, quantity, submitted, neededBy, entered: day, for: one, ...at }) => ({
      id: `${request}/${line}`, purchase_request: request, line_number: line, ...place(at), ...units, quantity: submitted ? 1000 : Number(quantity), ...(submitted ? { base_quantity: 1000, open_quantity: Number(quantity) } : {}),
      needed_by: neededBy, ...madeFor(one), ...entered(day),
    })));
    await write('erp_purchase_order', once(books.purchases.map(({ order, confirmed, date }) => ({ id: order, order_number: order, supplier: idOf('MILL'), currency: 'USD', status: confirmed ? 'confirmed' : 'draft', order_date: date }))));
    await write('erp_purchase_order_line', books.purchases.map(({ order, line, quantity, confirmed, expected, entered: day, request, for: one, ...at }) => ({
      id: `${order}/${line}`, purchase_order: order, supplier: idOf('MILL'), line_number: line, ...place(at), ...units, quantity: confirmed ? 1000 : Number(quantity), confirmed, open_quantity: confirmed ? Number(quantity) : 0,
      expected_on: expected, purchase_request_line: request ? `${request.document}/${request.line}` : null, ...madeFor(one), ...entered(day),
    })));
    await write('erp_bill_of_materials', books.bills.map(({ item, makes, otherUnit }) => ({ id: `bill of ${item}`, item: idOf(item), item_code: item, version: 1, status: 'active', active_key: idOf(item), makes: Number(makes), base_unit: otherUnit ? 'XBX' : PIECE })));
    await write('erp_bill_of_materials_line', books.bills.flatMap(({ item: product, lines }) => lines.map(({ item, quantity, waste }, i) => (
      { id: `bill of ${product}/${i + 1}`, bill: `bill of ${product}`, line_number: i + 1, item: idOf(item), item_code: item, ...units, quantity: Number(quantity), base_quantity: Number(quantity), base_units_per_unit: 1, waste_percent: waste === undefined ? null : Number(waste), how_taken: 'when_reported' }
    ))));
    await write('erp_reorder_level', books.levels.map(({ minimum, ...at }) => ({ id: `level ${at.item} ${at.warehouse}`, ...place(at), item_code: at.item, unit: PIECE, minimum: Number(minimum), target: Number(minimum) })));

    // What waits, what is held and a blocked batch lie beside the goods that can be used.
    const good = books.stock.map(({ quantity, ...at }) => ({ id: `stock ${at.item} ${at.warehouse}`, ...place(at), item_code: at.item, unit: PIECE, on_hand: Number((Number(quantity) + 3).toFixed(5)), waiting: 1, held: 2, batch_key: 'none' }));
    await write('erp_batch', books.items.map(({ code }) => ({ id: `blocked ${code}`, batch_number: `B-${code}`, item: idOf(code), blocked_since: `${books.today}T01:00:00.000Z` })));
    const blocked = books.stock.map(({ item, warehouse }) => ({ id: `blocked ${item} ${warehouse}`, ...place({ item, warehouse }), item_code: item, unit: PIECE, on_hand: 50, batch: `blocked ${item}`, batch_key: `blocked ${item}` }));
    await write('erp_stock_balance', [...good, ...blocked]);
  };

  it.each(Array.from({ length: BOOKS }, (_, i) => FROM + i))('seed %i', async (seed) => {
    const books = randomBooks({ seed, today: new Date().toISOString().slice(0, 10), rework: seed % 3 === 0, halves: seed % 3 === 1 });
    if (!books.main) return; // rule 252: the run says that nothing is planned, which test/planning/run.test.ts looks at
    await app.empty();
    await enter(books);
    await app.plan();
    await expectSamePlan(app, books);
  });
});
