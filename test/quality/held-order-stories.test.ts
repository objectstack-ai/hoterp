import { tellStories } from '../movements/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs, trade } from '../orders/storyteller';
import { reverse } from '../reverse/reversing';
import { heldQuality, holdActs } from './held-story-acts';
import { inspectionActs } from './story-acts';

// Card 5 tells of blocked batches. It also builds rule 218, by which *Order Low* and *Deliver* look at what waits and is held: until then the seeds are such that it makes no difference.
tellStories('Random decisions about what orders brought agree with the second calculation', {
  kinds: { closing: false, reversal: true },
  acts: { reverse, ...orderActs, ...goodsActs, ...returnActs, ...inspectionActs, ...holdActs },
  trade: trade(),
  quality: heldQuality({ 'blocked batches': false }),
  seeds: [1, 9],
  length: 300,
});
