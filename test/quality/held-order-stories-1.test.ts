import { tellStories } from '../movements/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs, trade } from '../orders/storyteller';
import { reverse } from '../reverse/reversing';
import { heldQuality, holdActs } from './held-story-acts';
import { inspectionActs } from './story-acts';

// *Return* leaves out what is held, Post refuses it, and a hold has more left than its receipt line (rule 213). The other seeds are in `held-order-stories.test.ts` and beside it.
tellStories('Random decisions about what orders brought agree with the second calculation', {
  kinds: { closing: false, reversal: true },
  acts: { reverse, ...orderActs, ...goodsActs, ...returnActs, ...inspectionActs, ...holdActs },
  trade: trade(),
  quality: heldQuality({ 'blocked batches': false }),
  seeds: [1],
  length: 200,
});

// Somebody changes a draft that *Return* made.
tellStories('Random decisions about what orders brought, told for a shorter time, agree with the second calculation', {
  kinds: { closing: false, reversal: true },
  acts: { reverse, ...orderActs, ...goodsActs, ...returnActs, ...inspectionActs, ...holdActs },
  trade: trade(),
  quality: heldQuality({ 'blocked batches': false }),
  seeds: [9],
  length: 80,
});
