import { cel } from '@objectstack/spec';
import { defineSeed, type Seed } from '@objectstack/spec/data';
import { HoldDecision } from '../../objects/hold-decision.object.js';
import { Hold } from '../../objects/hold.object.js';
import { InspectionCheck } from '../../objects/inspection-check.object.js';
import { Inspection } from '../../objects/inspection.object.js';
import { ProductionReportCost } from '../../objects/production-report-cost.object.js';
import { ProductionReport } from '../../objects/production-report.object.js';
import { StockLedger } from '../../objects/stock-ledger.object.js';
import { inspectionPlans, TOPS } from './plans.js';

// The tops of ../making/work-orders.ts, inspected after sawing. Three were sawn yesterday morning: one went on, one was too short and was scrapped, and one is held. The fourth, sawn
// in the afternoon, waits for its inspection. The reports took the panels and the edging of the four, like those of the past, so ../posted-stock.ts has that much less in the workshop.
// test/quality/workshop/demo.test.ts does the same with the buttons and compares.
const env: Seed['env'] = ['dev'];
const ORDER = 'demo-work-order-tops';
const pieces = { work_order: ORDER, operation: `${ORDER}-op-10` };
const ON_CART = 'Bench 2, on the cart';
/** Of the form of the reports in ../posted-stock.json, for the same reason: a ledger row names them. */
const [SAWN, SAWN_LATER] = ['00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000102'];
const [LOOKED_AT, WAITS] = ['demo-inspection-tops-1', 'demo-inspection-tops-2'];
const HELD = 'demo-hold-tops';
const yesterday = (time: string) => cel`daysAgo(1) + duration(${time})`;
const reportedBy = 'Marcus Reyes';
const inspector = 'Ingrid Solberg';

const report = (id: string, good_quantity: number, minutes: number, posted_at: ReturnType<typeof yesterday>) => ({
  id, ...pieces, status: 'posted', posted_at, product: 'TOP-180', base_unit: 'H87', report_date: cel`daysAgo(1)`, good_quantity, minutes, person: reportedBy, created_at: posted_at, created_by: reportedBy,
});
/** The goods of an inspection or a hold: the report that made them has no lines, so it is its own line. */
const madeBy = (source_record: string) => ({ item: 'TOP-180', unit: 'H87', ...pieces, source_object: 'erp_production_report', source_record, source_line: source_record, source_line_number: 0 });

/** What was measured and seen: of the three tops the plan has one measured. */
const FOUND: Record<string, object> = { 'Length': { value: 1796, result: 'not_ok', note: 'One 4 mm short, the others are right.' }, 'Corners are square': { result: 'ok' }, 'Edges are whole': { result: 'not_ok', note: 'One is chipped at the front.' } };
const checks = inspectionPlans.flatMap(({ records }) => records as Record<string, any>[]).filter(({ inspection_plan }) => inspection_plan === TOPS);

/** The panels and the edging that each report took, in the order of the materials of the work order. */
const TOOK: [report: string, number: string, posted_at: ReturnType<typeof yesterday>, taken: [item: string, unit: string, quantity: number][]][] = [
  [SAWN, 'RP-000021', yesterday('11h'), [['BRD-OAK-18', 'H87', 3], ['EDG-OAK-22', 'MTR', 17.01]]],
  [SAWN_LATER, 'RP-000022', yesterday('15h30m'), [['BRD-OAK-18', 'H87', 1], ['EDG-OAK-22', 'MTR', 5.67]]],
];
/** What ../posted-stock.ts has less in the workshop. */
export const takenForTops = (item: string) => TOOK.flatMap(([, , , taken]) => taken).reduce((sum, [one, , quantity]) => (one === item ? sum + quantity : sum), 0);

/** They stand after the work orders and the reports of the past, and before the drafts of reports. */
export const inspectedPieces: Seed[] = [
  defineSeed(ProductionReport, { env, externalId: 'id', records: [report(SAWN, 3, 95, yesterday('11h')), report(SAWN_LATER, 1, 30, yesterday('15h30m'))] }),
  defineSeed(StockLedger, {
    env,
    externalId: 'id',
    records: TOOK.flatMap(([source_record, source_document_number, posted_at, taken], i) => taken.map(([item, unit, quantity], j) => ({
      id: `maple_lane_ledger_tops_${i + 1}_${j + 1}`, ledger_date: cel`daysAgo(1)`, item, warehouse: 'WORKSHOP', quantity: -quantity, unit, reason: 'used_in_making', source_object: 'erp_production_report',
      source_record, source_line: `${ORDER}-material-${j + 1}`, source_line_number: j + 1, source_document_number, posted_by: reportedBy, posted_at,
    }))),
  }),
  defineSeed(ProductionReportCost, { env, externalId: 'id', records: [SAWN, SAWN_LATER].map((made) => ({ id: `${made}-cost`, report: made, hourly_rate: 48 })) }),
  defineSeed(Inspection, {
    env,
    externalId: 'id',
    records: [
      {
        id: LOOKED_AT, ...madeBy(SAWN), kind: 'made', plan: TOPS, status: 'done', quantity: 3, look_at_quantity: 3, where_they_stand: ON_CART, inspector,
        started_at: yesterday('11h20m'), finished_at: yesterday('11h45m'), accepted_quantity: 1, rejected_quantity: 2, not_ok_quantity: 2,
      },
      { id: WAITS, ...madeBy(SAWN_LATER), kind: 'made', plan: TOPS, status: 'open', quantity: 1, where_they_stand: ON_CART },
    ],
  }),
  defineSeed(InspectionCheck, {
    env,
    externalId: 'id',
    records: checks.map(({ inspection_plan: _, pieces: measured, ...check }, position) => ({
      id: `${LOOKED_AT}-${position + 1}`, inspection: LOOKED_AT, ...check, position, ...(measured ? { piece: 1 } : {}), ...FOUND[check.what],
    })),
  }),
  defineSeed(Hold, {
    env,
    externalId: 'id',
    records: [
      {
        id: HELD, ...madeBy(SAWN), kind: 'pieces', status: 'open', inspection: LOOKED_AT, quantity: 2, left_quantity: 1, not_ok_quantity: 2, reason: 'work', where_they_stand: ON_CART, responsible: inspector,
        what_is_wrong: 'One is 4 mm too short, and one is chipped at the front edge.', created_at: yesterday('11h45m'), created_by: inspector,
      },
    ],
  }),
  defineSeed(HoldDecision, {
    env,
    externalId: 'id',
    records: [{ id: `${HELD}-scrap`, hold: HELD, decided_on: cel`daysAgo(1)`, decision: 'scrap', quantity: 1, unit: 'H87', note: 'Too short to be saved.', decided_by: inspector, taken_back: false }],
  }),
];
