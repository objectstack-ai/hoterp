import { tellStories } from '../movements/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs } from '../orders/storyteller';
import { reverse } from '../reverse/reversing';
import { requestActs, requesting } from './story-acts';

// The seeds were chosen for how many kinds of steps are in them, and for goods that go back, or come after all, on a closed order for a request.
tellStories('Random purchase requests between orders, receipts, deliveries and returns agree with the second calculation', {
  kinds: { reversal: true, closing: false, 'next day': false },
  acts: { reverse, ...orderActs, ...goodsActs, ...returnActs, ...requestActs },
  trade: requesting(),
  seeds: [8, 91],
  length: 200,
});
