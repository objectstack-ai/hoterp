import { tellStories } from '../movements/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs, trade } from '../orders/storyteller';
import { inspectionActs, quality } from './story-acts';

// Holds made by hand, decisions and the reversal of what waits or is held are told by the card that builds them.
const INSPECTIONS = { holds: false, decisions: false, 'blocked batches': false };

// The seeds were chosen for what orders wait for: in both, accepting goods reserves them for an order.
tellStories('Random inspections of what orders bring agree with the second calculation', {
  kinds: { closing: false },
  acts: { ...orderActs, ...goodsActs, ...returnActs, ...inspectionActs },
  trade: trade(),
  quality: quality(INSPECTIONS),
  seeds: [37, 38],
  length: 200,
});
