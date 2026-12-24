import { cel } from '@objectstack/spec';
import { defineSeed, type Seed } from '@objectstack/spec/data';
import { StockBalance } from '../objects/stock-balance.object.js';
import { StockCountLine } from '../objects/stock-count-line.object.js';
import { StockCount } from '../objects/stock-count.object.js';
import { StockLedger } from '../objects/stock-ledger.object.js';
import { StockMovementLine } from '../objects/stock-movement-line.object.js';
import { StockMovement } from '../objects/stock-movement.object.js';
import saved from './posted-stock.json' with { type: 'json' };

// Two months of posted stock at Maple Lane Furniture: what the real actions wrote when test/mixed/demo.test.ts played the story of
// test/mixed/maple-lane.ts. ⛔ posted-stock.json is never edited by hand. The head of that test says how to save it anew.
//
// Days are counted back from the day the development server first loads them, so the demo company is always up to date: 42 is 42 days
// before, and "42 10:15:00" is a quarter past ten on that day, in UTC. The documents have the first numbers of the company, so this
// list stands before the drafts in index.ts.
const env: Seed['env'] = ['dev'];

const day = (ago: number) => cel`daysAgo(${ago})`;
const moment = (text: string) => {
  const [ago, time] = text.split(' ');
  const [hours, minutes, seconds] = time.split(':');
  return cel`daysAgo(${Number(ago)}) + duration(${`${hours}h${minutes}m${seconds}s`})`;
};

/** Documents first, because their lines name them, and a row before the one that reverses it. */
export const postedStock: Seed[] = [
  defineSeed(StockMovement, {
    env,
    externalId: 'id',
    records: saved.movements.map((row) => ({ ...row, movement_date: day(row.movement_date), created_at: moment(row.created_at) })),
  }),
  defineSeed(StockMovementLine, { env, externalId: 'id', records: saved.movementLines }),
  defineSeed(StockCount, {
    env,
    externalId: 'id',
    records: saved.counts.map((row) => ({ ...row, created_at: moment(row.created_at) })),
  }),
  defineSeed(StockCountLine, {
    env,
    externalId: 'id',
    records: saved.countLines.map((row) => ({ ...row, counted_on: moment(row.counted_on) })),
  }),
  defineSeed(StockLedger, {
    env,
    externalId: 'id',
    // Its source is named by an object and a record, which is not a lookup, so the loader does not see by itself that the documents come first.
    dependsOn: ['erp_stock_movement', 'erp_stock_count'],
    records: saved.ledger.map((row) => ({ ...row, ledger_date: day(row.ledger_date), posted_at: moment(row.posted_at) })),
  }),
  defineSeed(StockBalance, {
    env,
    externalId: 'id',
    records: saved.balances.map((row) => ({ ...row, ...(row.last_counted_at ? { last_counted_at: moment(row.last_counted_at) } : {}) })),
  }),
];
