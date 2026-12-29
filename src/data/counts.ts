import { defineSeed, type Seed } from '@objectstack/spec/data';
import { StockCountLine } from '../objects/stock-count-line.object.js';
import { StockCount } from '../objects/stock-count.object.js';

// A count of the shop of Maple Lane Furniture that is under way, to go on with and to post: the chairs are counted, the rest is not.
// Its number is the next one of the company, so it is known by its id.
const env: Seed['env'] = ['dev'];
const SHOP_COUNT = 'maple-lane-shop-count';

const counts = defineSeed(StockCount, {
  env,
  externalId: 'id',
  records: [{ id: SHOP_COUNT, warehouse: 'STORE', note: 'The chairs are done. Desks and storage are still to be counted.' }],
});

const lines = defineSeed(StockCountLine, {
  env,
  externalId: ['stocktake', 'item'],
  records: [
    { item: 'CHR-OAK', counted_quantity: 14 },
    { item: 'CHR-UPH', counted_quantity: 6 },
    { item: 'CHR-FLD', counted_quantity: 3 },
    { item: 'DSK-120' },
    { item: 'DSK-120-2' },
    { item: 'DSK-160' },
    { item: 'SHF-5' },
    { item: 'CAB-2D' },
  ].map((line) => ({ stocktake: SHOP_COUNT, ...line })),
});

/** The count first: its lines name it. */
export const draftCounts: Seed[] = [counts, lines];
