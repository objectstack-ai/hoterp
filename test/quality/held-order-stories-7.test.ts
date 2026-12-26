import { tellStories } from '../movements/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs, trade } from '../orders/storyteller';
import { reverse } from '../reverse/reversing';
import { heldQuality, holdActs } from './held-story-acts';
import { inspectionActs } from './story-acts';

// Seed 7 of `held-order-stories.test.ts`: *Order Low* and *Deliver* look at what waits and is held (rule 218). Blocked batches have stories of their own.
tellStories('Random decisions about what orders brought agree with the second calculation', {
  kinds: { closing: false, reversal: true },
  acts: { reverse, ...orderActs, ...goodsActs, ...returnActs, ...inspectionActs, ...holdActs },
  trade: trade(),
  quality: heldQuality({ 'blocked batches': false }),
  seeds: [7],
  length: 300,
});
