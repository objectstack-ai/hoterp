import { cel } from '@objectstack/spec';
import { defineSeed, type Seed } from '@objectstack/spec/data';
import { StockBalance } from '../../objects/stock-balance.object.js';
import { StockLedger } from '../../objects/stock-ledger.object.js';
import { StockMovementLine } from '../../objects/stock-movement-line.object.js';
import { StockMovement } from '../../objects/stock-movement.object.js';
import { jobId } from './jobs.js';

// What makes the maintenance of Maple Lane Furniture whole: who does it, and the spare parts that two of the past jobs took. A delivery came in, the saw got one of the
// new blades, and for the back drill somebody fetched a belt too many, which came back.
//
// This is what Post would have written: test/equipment/parts/demo.test.ts posts the same movements and compares. They get their numbers when they are saved, after
// the drafts of parts.ts, and the ledger names those. ⛔ Never write such a number on a movement here: its counter would not know, and the next new movement would be
// refused for having a number that exists.
const env: Seed['env'] = ['dev'];
const at = (ago: number, time: string) => cel`daysAgo(${ago}) + duration(${time})`;

/** Beside the position that objectstack.config.ts gives each of them, which can be one only. They look after the machines and have the jobs. */
const positions: Seed = {
  object: 'sys_user_position',
  externalId: ['user_id', 'position'],
  mode: 'ignore',
  env,
  records: [
    { user_id: 'Dana Whitfield', position: 'erp_maintenance_manager' },
    { user_id: 'Marcus Reyes', position: 'erp_technician' },
  ],
};

interface Moved {
  id: string;
  number: string;
  by: string;
  ago: number;
  /** When it was entered and when it was posted. */
  times: [entered: string, posted: string];
  movement: Record<string, unknown>;
  lines: [item: string, quantity: number, unit_cost?: number][];
}
const PIECE = 'H87';
const MOVED: Moved[] = [
  {
    id: 'maple_lane_sm_parts_bought', number: 'SM-000051', by: 'Dana Whitfield', ago: 56, times: ['10h20m', '10h30m'],
    movement: { movement_type: 'receipt', reason: 'purchase', to_warehouse: 'WORKSHOP', supplier: 'S-1003', party_document_number: 'DN-47902', note: 'Spare parts for the machines.' },
    lines: [['BLD-300', 3, 64.5], ['BLT-V13', 4, 11.8], ['LUB-CHAIN', 3, 7.2]],
  },
  {
    id: 'maple_lane_sm_parts_saw_blade', number: 'SM-000052', by: 'Marcus Reyes', ago: 52, times: ['6h50m', '6h55m'],
    movement: { movement_type: 'issue', reason: 'own_use', from_warehouse: 'WORKSHOP', equipment: 'SAW-1', maintenance_job: jobId('saw_blade_2') },
    lines: [['BLD-300', 1]],
  },
  {
    id: 'maple_lane_sm_parts_drill', number: 'SM-000053', by: 'Marcus Reyes', ago: 33, times: ['9h5m', '9h10m'],
    movement: { movement_type: 'issue', reason: 'own_use', from_warehouse: 'WORKSHOP', equipment: 'DRILL-2', maintenance_job: jobId('drill_chuck'), note: 'The belt in case it has to be changed too.' },
    lines: [['LUB-CHAIN', 1], ['BLT-V13', 2]],
  },
  {
    id: 'maple_lane_sm_parts_drill_back', number: 'SM-000054', by: 'Marcus Reyes', ago: 33, times: ['9h45m', '9h50m'],
    movement: { movement_type: 'receipt', reason: 'brought_back', to_warehouse: 'WORKSHOP', equipment: 'DRILL-2', maintenance_job: jobId('drill_chuck'), note: 'The belts were still good.' },
    lines: [['BLT-V13', 2]],
  },
];

const movements = defineSeed(StockMovement, {
  env,
  externalId: 'id',
  records: MOVED.map(({ id, by, ago, times: [entered], movement, lines }) => ({
    id, status: 'posted', movement_date: cel`daysAgo(${ago})`, last_line_number: lines.length, created_by: by, created_at: at(ago, entered), ...movement,
  })),
});
const lines = defineSeed(StockMovementLine, {
  env,
  externalId: 'id',
  records: MOVED.flatMap(({ id, ago, movement, lines }) => lines.map(([item, quantity, unit_cost], i) => ({
    id: `${id}_${i + 1}`, stock_movement: id, line_number: i + 1, item, quantity, unit: PIECE, base_units_per_unit: 1, base_quantity: quantity,
    ...(unit_cost ? { unit_cost } : {}), ...(movement.supplier ? { supplier: String(movement.supplier), to_bill_quantity: quantity, not_here_quantity: 0 } : {}),
    ...(movement.equipment ? { machine_date: cel`daysAgo(${ago})` } : {}),
  }))),
});
const ledger = defineSeed(StockLedger, {
  env,
  externalId: 'id',
  dependsOn: ['erp_stock_movement'],
  records: MOVED.flatMap(({ id, number, by, ago, times: [, posted], movement, lines }) => lines.map(([item, quantity], i) => ({
    id: `${id.replace('_sm_', '_ledger_')}_${i + 1}`, ledger_date: cel`daysAgo(${ago})`, item, warehouse: 'WORKSHOP', quantity: movement.movement_type === 'issue' ? -quantity : quantity,
    unit: PIECE, reason: String(movement.reason), source_object: 'erp_stock_movement', source_record: id, source_line: `${id}_${i + 1}`, source_line_number: i + 1,
    source_document_number: number, posted_by: by, posted_at: at(ago, posted),
  }))),
});
/** What is left of them. */
const LEFT = { 'BLD-300': 2, 'BLT-V13': 4, 'LUB-CHAIN': 2 };
const balances = defineSeed(StockBalance, {
  env,
  externalId: 'id',
  records: Object.entries(LEFT).map(([item, on_hand], i) => ({ id: `maple_lane_balance_parts_${i + 1}`, item, item_code: item, warehouse: 'WORKSHOP', on_hand, unit: PIECE })),
});

/** What makes the demo company whole: who maintains its machines, and the parts they used. */
export const maintenanceOfTheCompany: Seed[] = [positions, movements, lines, ledger, balances];
