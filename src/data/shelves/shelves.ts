import { defineSeed, type Seed } from '@objectstack/spec/data';
import { Shelf } from '../../objects/shelf.object.js';
import { StockBalance } from '../../objects/stock-balance.object.js';
import { StockLedger } from '../../objects/stock-ledger.object.js';
import { StockMovementLine } from '../../objects/stock-movement-line.object.js';
import { StockMovement } from '../../objects/stock-movement.object.js';
import { UsualShelf } from '../../objects/usual-shelf.object.js';
import { counted } from '../posted-stock.js';
import saved from './saved.json' with { type: 'json' };

// The main warehouse of Maple Lane Furniture has three rows with four shelves each since yesterday. Fittings stand in A, more of them and what is kept in cans in B, boards, packaging and chairs in C. What is
// not put away yet is not on a shelf, and the shop has none. The transfer that put the goods there was posted when test/shelves/demo-saved.test.ts played it on the company without. ⛔ saved.json is never edited by hand.
const env: Seed['env'] = ['dev'];

const ROWS = { A: 'Fittings', B: 'Fittings, Oil and Glue', C: 'Boards, Packaging and Furniture' };
const idOf = (code: string) => `maple_lane_shelf_${code.toLowerCase().replace('-', '_')}`;
const taken: Record<string, number> = saved.taken;
const used = new Set<string>(saved.used);
const CODES = Object.keys(ROWS).flatMap((row) => [row, ...['01', '02', '03', '04'].map((number) => `${row}-${number}`)]);

/** What the story puts where. Of several shelves of one item the first is where it is put as a rule. */
export const ON_SHELVES: { item: string; batch?: string; shelf: string; quantity: number }[] = [
  { item: 'SCR-4X40', shelf: 'A-01', quantity: 2400 },
  { item: 'SCR-6X60', shelf: 'A-02', quantity: 800 },
  { item: 'DOW-8X40', shelf: 'A-03', quantity: 1000 },
  { item: 'HNG-35', shelf: 'A-04', quantity: 100 },
  { item: 'HDL-128', shelf: 'B-01', quantity: 75 },
  { item: 'HNG-35', shelf: 'B-01', quantity: 50 },
  { item: 'RUN-450', shelf: 'B-02', quantity: 10 },
  { item: 'LEG-710', shelf: 'B-03', quantity: 12 },
  { item: 'OIL-NAT', batch: 'HN-4502', shelf: 'B-04', quantity: 20 },
  { item: 'GLU-WOOD', batch: 'WG-215', shelf: 'B-04', quantity: 12.5 },
  { item: 'BRD-OAK-18', shelf: 'C-01', quantity: 40 },
  { item: 'BRD-BIR-12', shelf: 'C-02', quantity: 40 },
  { item: 'PCK-DESK', shelf: 'C-03', quantity: 20 },
  { item: 'CHR-UPH', shelf: 'C-04', quantity: 4 },
];

const shelves = defineSeed(Shelf, {
  env,
  externalId: 'id',
  records: CODES.map((code) => {
    const row = code.split('-')[0]!;
    return {
      id: idOf(code), warehouse: 'WORKSHOP', code,
      ...(code === row ? { name: ROWS[row as keyof typeof ROWS] } : { stands_in: idOf(row) }),
      ...(used.has(idOf(code)) ? { used: true } : {}),
    };
  }),
});
const usual = defineSeed(UsualShelf, {
  env,
  externalId: 'id',
  records: ON_SHELVES.filter(({ item }, i) => ON_SHELVES.findIndex((one) => one.item === item) === i).map(({ item, shelf }) => ({
    id: `maple_lane_usual_shelf_${item.toLowerCase().replaceAll('-', '_')}`, item, warehouse: 'WORKSHOP', shelf: idOf(shelf),
  })),
});
/** They stand there before the story begins. */
export const shelvesOfTheCompany: Seed[] = [shelves];
const goodsOnShelves: Seed[] = [
  shelves,
  usual,
  defineSeed(StockMovement, { env, externalId: 'id', records: counted(saved.erp_stock_movement) }),
  defineSeed(StockMovementLine, { env, externalId: 'id', records: counted(saved.erp_stock_movement_line) }),
  defineSeed(StockLedger, { env, externalId: 'id', dependsOn: ['erp_stock_movement'], records: counted(saved.erp_stock_ledger) }),
  defineSeed(StockBalance, { env, externalId: 'id', records: counted(saved.erp_stock_balance) }),
];

/** The line of the delivery to the hotel says from which shelf the chairs are fetched. */
const FETCHED: Record<string, string> = { maple_lane_so_hotel_1: idOf('C-04') };
const five = (quantity: number) => Number(quantity.toFixed(5));
/** The company with its shelves: what lies on them is taken from what is not on a shelf. A record is loaded once, so this is no list of its own that comes after them. */
export const withShelves = (seeds: Seed[]): Seed[] => [
  ...seeds.map((seed) => (seed.object === 'erp_stock_balance'
    ? { ...seed, records: seed.records.map((row) => (taken[String(row.id)] ? { ...row, on_hand: five(Number(row.on_hand) - taken[String(row.id)]!) } : row)) }
    : seed.object === 'erp_delivery_line'
      ? { ...seed, records: seed.records.map((row) => (String(row.delivery) === 'maple_lane_dl_hotel' && FETCHED[String(row.order_line)] ? { ...row, shelf: FETCHED[String(row.order_line)] } : row)) }
      : seed)),
  ...goodsOnShelves,
];

const LAST = new Set(goodsOnShelves.map((seed) => JSON.stringify(seed)));
/** The company before that. The config holds copies of the lists, so they are compared by what they say. */
export const withoutShelves = (seeds: Seed[]): Seed[] =>
  seeds.filter((seed) => !LAST.has(JSON.stringify(seed))).map((seed) => (seed.object === 'erp_stock_balance'
    ? { ...seed, records: seed.records.map((row) => (taken[String(row.id)] ? { ...row, on_hand: five(Number(row.on_hand) + taken[String(row.id)]!) } : row)) }
    : seed.object === 'erp_delivery_line' ? { ...seed, records: seed.records.map(({ shelf: _, ...row }) => row) } : seed));
