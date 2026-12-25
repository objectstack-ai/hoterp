import { tellStories } from '../movements/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs } from '../orders/storyteller';
import { requestActs, requesting } from '../requests/story-acts';
import { reverse } from '../reverse/reversing';
import { whenAsked } from './story-plans';

// As in installed-stories.test.ts, with purchase requests, what is ordered from them, and no work orders.
tellStories('A plan in the middle of random sales, purchases and requests agrees with the second calculation', {
  kinds: { reversal: true, closing: false, 'next day': false }, acts: { reverse, ...orderActs, ...goodsActs, ...returnActs, ...requestActs }, trade: requesting(), seeds: [3], length: 200, meanwhile: whenAsked(20),
});
