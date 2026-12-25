import { tellStories } from '../movements/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs, trade } from '../orders/storyteller';
import { inspectionActs, quality } from './story-acts';

// Holds made by hand, decisions, blocked batches and the reversal of what waits or is held are told by the cards that build them.
const INSPECTIONS = { holds: false, decisions: false, 'blocked batches': false };

tellStories('Random receipts, returns and inspections between random movements agree with the second calculation', {
  kinds: { closing: false },
  acts: inspectionActs,
  quality: quality(INSPECTIONS),
  length: 200,
});

tellStories('Random inspections of what orders bring agree with the second calculation', {
  kinds: { closing: false },
  acts: { ...orderActs, ...goodsActs, ...returnActs, ...inspectionActs },
  trade: trade(),
  quality: quality(INSPECTIONS),
  length: 250,
});
