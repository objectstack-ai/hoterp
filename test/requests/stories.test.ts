import { tellStories } from '../movements/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { orderActs } from '../orders/storyteller';
import { reverse } from '../reverse/reversing';
import { requestActs, requesting } from './story-acts';

tellStories('Random purchase requests between orders, receipts and deliveries agree with the second calculation', {
  kinds: { reversal: true, closing: false, 'next day': false },
  acts: { reverse, ...orderActs, ...goodsActs, ...requestActs },
  trade: requesting({ returns: false }),
  length: 250,
});
