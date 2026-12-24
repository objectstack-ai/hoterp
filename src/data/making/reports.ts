import { cel } from '@objectstack/spec';
import { defineSeed, type Seed } from '@objectstack/spec/data';
import { ProductionReportCost } from '../../objects/production-report-cost.object.js';
import { ProductionReport } from '../../objects/production-report.object.js';
import { StockBalance } from '../../objects/stock-balance.object.js';
import { StockLedger } from '../../objects/stock-ledger.object.js';
import { StockMovementLine } from '../../objects/stock-movement-line.object.js';
import { StockMovement } from '../../objects/stock-movement.object.js';
import { WorkOrderMaterial } from '../../objects/work-order-material.object.js';
import { WorkOrderOperation } from '../../objects/work-order-operation.object.js';
import { WorkOrder } from '../../objects/work-order.object.js';

// An order in the middle of its work: six plain tops, of which one was cut too short and made again. Three are sanded and in stock, and three wait at the last
// operation. Then a report that is entered and not posted, and somebody who has just started, both at orders of work-orders.ts.
//
// The order and its three reports are what the buttons would have written. test/making/reports/demo.test.ts plays them with the buttons and compares, and takes
// them back. Their materials were bought for them and are used up, so the balances of posted-stock.json stay as they are. The numbers of posted documents stand
// on the ledger too. They are the next ones on a new database, and are not written on the documents, because the app would give a written one a second time.
const env: Seed['env'] = ['dev'];
const at = (ago: number, time: string) => cel`daysAgo(${ago}) + duration(${time})`;

const RECEIPT = { id: 'maple_lane_sm_plain_tops', number: 'SM-000066' };
const ORDER = 'demo-work-order-plain-tops';
const [CUT, SAND] = [`${ORDER}-op-10`, `${ORDER}-op-20`];
const PRODUCT = { product: 'TOP-180', base_unit: 'H87' };
const MATERIALS = [{ item: 'BRD-OAK-18', unit: 'H87', each: 1 }, { item: 'EDG-OAK-22', unit: 'MTR', each: 6 }].map((material, i) => ({ ...material, line_number: i + 1, id: `${ORDER}-material-${i + 1}` }));
const [ORDERED, USED, MADE] = [6, 7, 3];

const purchase: Seed[] = [
  defineSeed(StockMovement, {
    env,
    externalId: 'id',
    records: [{
      id: RECEIPT.id, status: 'posted', movement_type: 'receipt', reason: 'purchase', movement_date: cel`daysAgo(4)`, to_warehouse: 'WORKSHOP',
      supplier: 'S-1001', party_document_number: 'NW-20853', note: 'For the plain tops.', last_line_number: 2, created_at: at(4, '9h5m'), created_by: 'Marcus Reyes',
    }],
  }),
  defineSeed(StockMovementLine, {
    env,
    externalId: 'id',
    records: MATERIALS.map(({ item, unit, each, line_number }) => ({
      id: `${RECEIPT.id}_${line_number}`, stock_movement: RECEIPT.id, line_number, item, quantity: each * USED, unit, base_units_per_unit: 1, base_quantity: each * USED,
    })),
  }),
];

const order: Seed[] = [
  defineSeed(WorkOrder, {
    env,
    externalId: 'id',
    records: [{
      id: ORDER, ...PRODUCT, bill: null, bill_makes: 1, quantity: ORDERED, may_exceed_percent: 0, status: 'released', revision: 1, to_make_quantity: ORDERED, made_quantity: MADE, open_quantity: ORDERED - MADE,
      material_warehouse: 'WORKSHOP', product_warehouse: 'WORKSHOP', start_on: cel`daysAgo(3)`, due_on: cel`daysFromNow(1)`, last_line_number: 2, first_released_at: at(4, '10h'),
      last_posted_on: cel`daysAgo(2)`, note: 'Without oil. The customer paints them.',
    }],
  }),
  defineSeed(WorkOrderOperation, {
    env,
    externalId: 'id',
    records: [
      {
        id: CUT, operation_number: 10, name: 'Cut and edge', work_center: 'SAW', setup_minutes: 15, minutes: 15, planned_minutes: 105,
        good_quantity: 6, scrapped_quantity: 1, minutes_reported: 125, ready_quantity: 0, left_to_do_quantity: 0,
      },
      {
        id: SAND, operation_number: 20, name: 'Sand', work_center: 'FINISH', setup_minutes: 0, minutes: 12, planned_minutes: 72,
        good_quantity: 3, scrapped_quantity: 0, minutes_reported: 40, ready_quantity: 3, left_to_do_quantity: 3,
      },
    ].map((operation) => ({ ...operation, ...PRODUCT, work_order: ORDER, reported: true, released: true, due_on: cel`daysFromNow(1)` })),
  }),
  defineSeed(WorkOrderMaterial, {
    env,
    externalId: 'id',
    records: MATERIALS.map(({ id, item, unit, each, line_number }) => ({
      id, work_order: ORDER, line_number, item, base_quantity: each, base_unit: unit, waste_percent: 0, how_taken: 'when_reported', operation: CUT, warehouse: 'WORKSHOP', released: true,
      planned_quantity: each * ORDERED, required_quantity: each * ORDERED, taken_quantity: each * USED, used_quantity: each * USED, owed_quantity: 0, still_needed_quantity: 0,
      more_than_planned_quantity: each * (USED - ORDERED),
    })),
  }),
];

interface Reported {
  number: string;
  operation: string;
  ago: number;
  time: string;
  good: number;
  scrapped?: number;
  minutes: number;
  rate: number;
  note?: string;
}
const REPORTED: Reported[] = [
  { number: 'RP-000001', operation: CUT, ago: 3, time: '15h40m', good: 4, scrapped: 1, minutes: 90, rate: 48, note: 'One was cut too short.' },
  { number: 'RP-000002', operation: CUT, ago: 2, time: '9h20m', good: 2, minutes: 35, rate: 48, note: 'One of them again.' },
  { number: 'RP-000003', operation: SAND, ago: 2, time: '16h5m', good: MADE, minutes: 40, rate: 40 },
];
const reportId = (number: string) => `maple_lane_${number.toLowerCase().replace('-', '_')}`;
const by = { person: 'Marcus Reyes', created_by: 'Marcus Reyes' };

const reports: Seed[] = [
  defineSeed(ProductionReport, {
    env,
    externalId: 'id',
    records: [
      ...REPORTED.map(({ number, operation, ago, time, good, scrapped = 0, minutes, note }) => ({
        id: reportId(number), status: 'posted', ...PRODUCT, ...by, work_order: ORDER, operation, report_date: cel`daysAgo(${ago})`, good_quantity: good, scrapped_quantity: scrapped,
        ...(scrapped ? { scrap_reason: 'work' } : {}), minutes, note, created_at: at(ago, time), posted_at: at(ago, time),
      })),
      // To try Post on: it takes the panels and the edging of four desks.
      {
        id: 'maple_lane_draft_desks', status: 'draft', ...by, work_order: 'demo-work-order-coworking', operation: 'demo-work-order-coworking-op-10', report_date: cel`today()`, good_quantity: 4, minutes: 85,
      },
      // Somebody at work. The hook writes by what Start and Report find it.
      {
        id: 'maple_lane_started_chairs', status: 'draft', ...by, work_order: 'demo-work-order-library', operation: 'demo-work-order-library-op-20', report_date: cel`today()`,
        started_at: cel`now() - duration("25m")`,
      },
    ],
  }),
  defineSeed(ProductionReportCost, { env, externalId: 'id', records: REPORTED.map(({ number, rate }) => ({ id: `${reportId(number)}_cost`, report: reportId(number), hourly_rate: rate })) }),
];

const stock: Seed[] = [
  defineSeed(StockLedger, {
    env,
    dependsOn: ['erp_production_report'], // the row names its document in a field that may name any, so the loader does not see this by itself
    externalId: 'id',
    records: [
      ...MATERIALS.map(({ item, unit, each, line_number }) => ({
        ledger_date: cel`daysAgo(4)`, posted_at: at(4, '9h10m'), item, unit, quantity: each * USED, reason: 'purchase', source_object: 'erp_stock_movement', source_record: RECEIPT.id,
        source_line: `${RECEIPT.id}_${line_number}`, source_line_number: line_number, source_document_number: RECEIPT.number,
      })),
      ...REPORTED.flatMap(({ number, operation, ago, time, good, scrapped = 0 }) => {
        const row = {
          ledger_date: cel`daysAgo(${ago})`, posted_at: at(ago, time), source_object: 'erp_production_report', source_record: reportId(number), source_document_number: number,
        };
        if (operation === SAND) return [{ ...row, item: PRODUCT.product, unit: PRODUCT.base_unit, quantity: good, reason: 'made', source_line: reportId(number), source_line_number: 0 }];
        return MATERIALS.map(({ id, item, unit, each, line_number }) => ({
          ...row, item, unit, quantity: -each * (good + scrapped), reason: 'used_in_making', source_line: id, source_line_number: line_number,
        }));
      }),
    ].map((row, i) => ({ id: `maple_lane_ledger_plain_tops_${i + 1}`, warehouse: 'WORKSHOP', posted_by: 'Marcus Reyes', ...row })),
  }),
  defineSeed(StockBalance, {
    env, externalId: 'id', records: [{ id: 'maple_lane_balance_plain_tops', item: 'TOP-180', item_code: 'TOP-180', warehouse: 'WORKSHOP', on_hand: MADE, unit: 'H87' }],
  }),
];

/** What was reported at one order, a draft, and somebody who has just started. */
export const productionReports: Seed[] = [...purchase, ...order, ...reports, ...stock];
