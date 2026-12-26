import { reverse } from '../../reverse/reversing';
import { tellStories } from '../../movements/storyteller';
import { goodsActs } from '../../orders/goods/story-acts';
import { returnActs } from '../../orders/returns/story-acts';
import { orderActs } from '../../orders/storyteller';
import { billActs, billsToCustomers } from '../storyteller';

// Beside `stories.test.ts`, so that CI can run the two at the same time.
tellStories('Random orders, deliveries, returns, bills and credits to customers agree with the second calculation', {
  kinds: { reversal: true },
  acts: { reverse, ...orderActs, ...goodsActs, ...returnActs, ...billActs },
  trade: billsToCustomers({ credits: true }),
  seeds: [134],
  length: 200,
});
