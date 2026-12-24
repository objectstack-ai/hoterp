import { tellStories } from '../movements/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { orderActs } from '../orders/storyteller';
import { reverse } from '../reverse/reversing';
import { requestActs, requesting } from './story-acts';

// In these two every button of a request and of its lines does its work, and most of them are refused too.
tellStories('Random purchase requests between orders, receipts and deliveries agree with the second calculation', {
  kinds: { reversal: true, closing: false, 'next day': false },
  acts: { reverse, ...orderActs, ...goodsActs, ...requestActs },
  trade: requesting({ returns: false }),
  seeds: [29, 64],
  length: 200,
});
