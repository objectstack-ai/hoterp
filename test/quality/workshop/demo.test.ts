import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../../../objectstack.config';
import { inspectedPieces } from '../../../src/data/quality/workshop';
import { ProductionHome } from '../../../src/dashboards/production.dashboard';
import { demoCompany } from '../../../src/data';
import { openShop, type Shop } from './shop';

const done = { ok: true };
type Row = Record<string, any>;
const TOPS = 'demo-work-order-tops';

/** The desk tops of Maple Lane Furniture that were inspected after sawing, as a new installation has them. */
describe('Maple Lane Furniture inspects what it makes', () => {
  const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
  let shop: Shop;
  beforeAll(async () => {
    shop = await openShop({ ...config, data: [staff, ...demoCompany] } as typeof config);
    for (const [object, code] of Object.entries({ erp_item: 'code', erp_warehouse: 'code', erp_batch: 'batch_number', erp_inspection_plan: 'name' })) for (const row of await shop.rows(object)) shop.know(row[code], row.id);
  });
  afterAll(() => shop?.close());

  /** What the rows of an order say, without who did it, when, and the numbers and ids of the documents. The place of an inspection names its order by number too. */
  const NOT_COMPARED = /^(id|name|.*_at|.*_by|.*_on|.*_number|person|inspector|responsible|organization_id|owner_id|report_date|source_.*|notice_.*|started_key|note)$/;
  const isRecord = new Set(['work_order', 'operation', 'inspection', 'hold', 'report']);
  const kept = (row: Row) => Object.fromEntries(Object.entries(row)
    .filter(([field, value]) => value !== null && value !== undefined && value !== '' && !NOT_COMPARED.test(field))
    .map(([field, value]) => [field, isRecord.has(field) ? 'one' : typeof value === 'boolean' ? Number(value) : typeof value === 'string' && /^-?[\d.]+$/.test(value) ? Number(value) : typeof value === 'string' ? value.replace(/\bWO-\d+/, 'WO') : value]));
  const shown = async (order: string) => {
    const of = async (object: string, where: Row) => (await shop.rows(object, where));
    const inOrder = (rows: Row[], by: string) => [...rows].sort((a, b) => (a[by] < b[by] ? -1 : 1));
    const reports = inOrder(await of('erp_production_report', { work_order: order }), 'report_number');
    const inspections = inOrder(await of('erp_inspection', { work_order: order }), 'inspection_number');
    const holds = await of('erp_hold', { work_order: order });
    const several = async (object: string, field: string, rows: Row[], by: string) => (await Promise.all(rows.map(async ({ id }) => inOrder(await of(object, { [field]: id }), by).map(kept))));
    const took = async ({ id, report_number }: Row) => (await of('erp_stock_ledger', { source_record: id })).map((row) => [shop.codeOf(row.item), Number(row.quantity), row.reason, row.source_document_number === report_number]).sort();
    return {
      // One reserves its materials and the other does not.
      materials: (await shop.materials(order)).map(({ reserved_quantity: _, ...material }) => kept(material)), took: await Promise.all(reports.map(took)),
      operations: (await shop.operations(order)).map(kept), reports: reports.map(kept), costs: await several('erp_production_report_cost', 'report', reports, 'id'),
      inspections: inspections.map(kept), checks: await several('erp_inspection_check', 'inspection', inspections, 'position'),
      holds: holds.map(kept), decisions: await several('erp_hold_decision', 'hold', holds, 'id'),
    };
  };

  it('are what the buttons make of it', async () => {
    for (const { object, records } of inspectedPieces) expect((await shop.rows(object)).length, object).toBeGreaterThanOrEqual(records.length);
    const { product, bill, quantity } = await shop.order(TOPS);
    const { id } = await shop.create('production', 'erp_work_order', { product, bill, quantity: Number(quantity), reserve_stock: 'by_hand', material_warehouse: shop.idOf('WORKSHOP'), product_warehouse: shop.idOf('WORKSHOP') });
    await shop.release(id);
    await shop.did(id, 10, 3, 0, { minutes: 95 });
    const [first] = await shop.lookedAt(id, 10);
    const stand = (inspection: string) => shop.call('inspector', 'PATCH', `/data/erp_inspection/${inspection}`, { where_they_stand: 'Bench 2, on the cart' });
    expect(await stand(first.id)).toMatchObject(done);
    expect(await shop.inspections.start(first.id)).toMatchObject(done);
    const found: Row = { 'Length': { value: 1796, note: 'One 4 mm short, the others are right.' }, 'Corners are square': { result: 'ok' }, 'Edges are whole': { result: 'not_ok', note: 'One is chipped at the front.' } };
    for (const { id: check, what } of await shop.checksOf('erp_inspection', first.id)) expect(await shop.inspections.fill(check, found[what])).toMatchObject(done);
    const { data } = await shop.inspections.finish(first.id, { rejected: 2, reason: 'work', what_is_wrong: 'One is 4 mm too short, and one is chipped at the front edge.' });
    expect(await shop.held.decide(data.hold_id, 'scrap', 1, { note: 'Too short to be saved.' })).toMatchObject(done);
    await shop.did(id, 10, 1, 0, { minutes: 30 });
    const second = (await shop.lookedAt(id, 10)).find(({ status }) => status === 'open')!;
    expect(await stand(second.id)).toMatchObject(done);
    expect(await shown(TOPS)).toEqual(await shown(id));
  });

  it('add up, and the round can go on: the fourth top is accepted, the chipped one is used, and three can be glued', async () => {
    await shop.workAddsUp();
    await shop.inspections.waitsAddUp();
    const waits = (await shop.lookedAt(TOPS, 10)).find(({ status }) => status === 'open')!;
    expect(await shop.pieces(TOPS, 10)).toEqual([3, 1, 1]);
    expect(await shop.inspections.start(waits.id)).toMatchObject(done);
    for (const { id, what } of await shop.checksOf('erp_inspection', waits.id)) expect(await shop.inspections.fill(id, what === 'Length' ? { value: 1800 } : { result: 'ok' })).toMatchObject(done);
    expect(await shop.inspections.finish(waits.id)).toMatchObject(done);
    const [{ id: hold }] = await shop.rows('erp_hold', { work_order: TOPS });
    expect(await shop.held.decide(hold, 'use', undefined, { note: 'The chip is on the side that nobody sees.' })).toMatchObject(done);
    expect([await shop.pieces(TOPS, 10), Number((await shop.operation(TOPS, 30)).ready_quantity)]).toEqual([[3, 0, 0], 3]);
  });

  it('are on the overview of production', () => {
    expect(ProductionHome.widgets.map(({ id }) => id)).toEqual(expect.arrayContaining(['pieces_to_inspect', 'pieces_held', 'scrap_decided']));
  });
});
