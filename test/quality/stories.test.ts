import { tellStories } from '../movements/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs, trade } from '../orders/storyteller';
import { inspectionActs, quality } from './story-acts';

// Holds made by hand, decisions, blocked batches and the reversal of what waits or is held are told by the cards that build them. Other seeds than these may stop at *Order* on
// what runs low (seed 3003 does): that it does not count what is held is rule 218, which comes with blocked batches.
const INSPECTIONS = { holds: false, decisions: false, 'blocked batches': false };

// The seeds were chosen for how much is inspected in them, with goods that customers sent back, splits and other plans.
tellStories('Random receipts, returns and inspections between random movements agree with the second calculation', {
  kinds: { closing: false },
  acts: inspectionActs,
  quality: quality(INSPECTIONS),
  seeds: [47, 50],
  length: 150,
});

// And these for what orders wait for: in both, accepting goods reserves them for an order.
tellStories('Random inspections of what orders bring agree with the second calculation', {
  kinds: { closing: false },
  acts: { ...orderActs, ...goodsActs, ...returnActs, ...inspectionActs },
  trade: trade(),
  quality: quality(INSPECTIONS),
  seeds: [37, 38],
  length: 200,
});
