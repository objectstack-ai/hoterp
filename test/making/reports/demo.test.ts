import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../../../objectstack.config';
import { batches } from '../../../src/data/batches';
import { billsOfMaterials } from '../../../src/data/making/bills';
import { productionReports } from '../../../src/data/making/reports';
import { workOrders } from '../../../src/data/making/work-orders';
import { masterData } from '../../../src/data/master-data';
import { draftMovements } from '../../../src/data/movements';
import { postedStock } from '../../../src/data/posted-stock';
import { day } from '../../fixtures/stock-company';
import { openFloor, type Floor } from './floor';

type Row = Record<string, any>;
const ORDER = 'demo-work-order-plain-tops';
const RECEIPT = 'maple_lane_sm_plain_tops';
const REPORTS = ['maple_lane_rp_000001', 'maple_lane_rp_000002', 'maple_lane_rp_000003'];

/** What was made at Maple Lane Furniture is data. Here it is seen that it is what the buttons write, and that they can go on with it. */
describe('The reports of the demo company', () => {
  const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
  let shop: Floor;
  let loaded: Record<string, number>;
  beforeAll(async () => {
    shop = await openFloor({ ...config, data: [staff, ...masterData, ...batches, ...postedStock, ...draftMovements, ...billsOfMaterials, ...workOrders, ...productionReports] } as typeof config);
    for (const [object, code] of Object.entries({ erp_item: 'code', erp_warehouse: 'code', erp_supplier: 'code', erp_batch: 'batch_number', erp_work_center: 'code' }))
      for (const row of await shop.rows(object)) shop.know(row[code], row.id);
    loaded = await shop.onHand();
  });
  afterAll(() => shop?.close());

  /** What is stored of the receipt, the order and its reports, without what differs between two of them: ids, numbers, and who did it when. */
  const stored = async (receipt: string, order: string, reports: string[]) => {
    const names = new Map([receipt, order, ...reports].map((id, i) => [id, `document ${i}`]));
    const rows: Row[] = [];
    const add = async (object: string, where: Row, title: string) => {
      const found = await shop.rows(object, where);
      for (const [i, { id }] of found.entries()) if (!names.has(id)) names.set(id, `${title} ${i}`);
      rows.push(...found);
    };
    await add('erp_stock_movement', { id: receipt }, 'receipt');
    await add('erp_stock_movement_line', { stock_movement: receipt }, 'line');
    await add('erp_work_order', { id: order }, 'order');
    rows.push(...(await shop.operations(order)).map((row, i) => (names.set(row.id, `operation ${i}`), row)));
    rows.push(...(await shop.materials(order)).map((row, i) => (names.set(row.id, `material ${i}`), row)));
    for (const id of reports) {
      await add('erp_production_report', { id }, 'report');
      await add('erp_production_report_cost', { report: id }, 'cost');
    }
    const ledger = await shop.ledger();
    for (const id of [receipt, ...reports]) rows.push(...ledger.filter(({ source_record }) => source_record === id));
    const differs = /^(id|name|.*_number|(created|updated|posted|first_released)_(at|by)|last_posted_on|posted_by|person|note|.*search.*|__.*)$/;
    const kept = /^(line|source_line|last_line|operation)_number$/;
    return rows.map((row) => Object.fromEntries(Object.entries(row)
      .filter(([field, value]) => value != null && value !== false && Number(value) !== 0 && (kept.test(field) || !differs.test(field)))
      .map(([field, value]) => [field, names.get(value) ?? (/_(date|on)$/.test(field) ? String(value).slice(0, 10) : value)])));
  };

  it('are loaded as they are written, and add up', async () => {
    await shop.addsUp();
    await shop.workAddsUp();
    expect(loaded).toMatchObject({ 'TOP-180 WORKSHOP': 3, 'BRD-OAK-18 WORKSHOP': 51, 'EDG-OAK-22 WORKSHOP': 192 });
    expect([await shop.progress(ORDER, 10), await shop.progress(ORDER, 20)]).toEqual([[6, 1, 125, 0, 0], [3, 0, 40, 3, 3]]);
    // The numbers of the others follow those that are written on the ledger, and the receipt's follows the drafts.
    const numbers = (await shop.rows('erp_production_report')).map(({ report_number }) => report_number).sort();
    expect(numbers).toEqual(['RP-000001', 'RP-000002', 'RP-000003', 'RP-000004', 'RP-000005']);
    const movements = (await shop.rows('erp_stock_movement')).map(({ movement_number }) => movement_number).sort();
    expect([movements.at(-1), new Set(movements).size]).toEqual(['SM-000066', movements.length]);
  });

  it('are what the buttons write', async () => {
    const receipt = await shop.create('clerk', 'erp_stock_movement', {
      movement_type: 'receipt', reason: 'purchase', movement_date: day(-4), to_warehouse: shop.idOf('WORKSHOP'), supplier: shop.idOf('S-1001'), party_document_number: 'NW-20853',
    });
    for (const [item, quantity] of [['BRD-OAK-18', 7], ['EDG-OAK-22', 42]] as const) expect(await shop.addLine(receipt.id, { item, quantity }, 'clerk')).toMatchObject({ ok: true });
    expect(await shop.post(receipt.id, 'clerk')).toMatchObject({ ok: true });

    const warehouse = shop.idOf('WORKSHOP');
    const { id: order } = await shop.create('production', 'erp_work_order', {
      product: shop.idOf('TOP-180'), bill: null, quantity: 6, material_warehouse: warehouse, product_warehouse: warehouse, start_on: day(-3), due_on: day(1),
    });
    const step = (values: Row) => shop.create('production', 'erp_work_order_operation', { work_order: order, reported: true, ...values });
    const cut = await step({ operation_number: 10, name: 'Cut and edge', work_center: shop.idOf('SAW'), setup_minutes: 15, minutes: 15 });
    await step({ operation_number: 20, name: 'Sand', work_center: shop.idOf('FINISH'), setup_minutes: 0, minutes: 12 });
    for (const [item, base_quantity] of [['BRD-OAK-18', 1], ['EDG-OAK-22', 6]] as const)
      await shop.create('production', 'erp_work_order_material', { work_order: order, item: shop.idOf(item), base_quantity, how_taken: 'when_reported', operation: cut.id });
    await shop.release(order);
    const reports: string[] = [];
    for (const [ago, number, good, scrapped, minutes] of [[3, 10, 4, 1, 90], [2, 10, 2, 0, 35], [2, 20, 3, 0, 40]] as const)
      reports.push((await shop.good(shop.dated(day(-ago), order, number, good, scrapped, { minutes }))).id);

    expect(await stored(RECEIPT, ORDER, REPORTS)).toEqual(await stored(receipt.id, order, reports));
    for (const id of reports.reverse()) await shop.good(shop.reverse(id));
  });

  it('can be gone on with, and taken back', async () => {
    // The draft, and the one who has just started.
    await shop.good(shop.postReport('maple_lane_draft_desks', 'production'));
    expect(await shop.progress('demo-work-order-coworking', 10)).toEqual([4, 0, 85, 8, 8]);
    const { started_key, person, operation, started_at } = await shop.reportOf('maple_lane_started_chairs');
    expect(started_key).toBe(`${operation}|${person}`);
    expect(Date.now() - Date.parse(started_at)).toBeGreaterThan(20 * 60_000);
    await shop.good(shop.stop('maple_lane_started_chairs', 'production'));

    for (const id of [...REPORTS].reverse()) await shop.good(shop.reverse(id));
    expect(await shop.order(ORDER)).toMatchObject({ made_quantity: 0, open_quantity: 6 });
    expect((await shop.onHand())['TOP-180 WORKSHOP'] ?? 0).toBe(0);
    await shop.addsUp();
    await shop.workAddsUp();
  });
});
