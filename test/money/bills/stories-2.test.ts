import { reverse } from '../../reverse/reversing';
import { tellStories } from '../../movements/storyteller';
import { goodsActs } from '../../orders/goods/story-acts';
import { returnActs } from '../../orders/returns/story-acts';
import { orderActs } from '../../orders/storyteller';
import { billActs, billsToCustomers } from '../storyteller';

// Beside `stories.test.ts`, so that CI can run the two at the same time.
tellStories('Random orders, deliveries, returns and bills to customers agree with the second calculation', {
  kinds: { reversal: true },
  acts: { reverse, ...orderActs, ...goodsActs, ...returnActs, ...billActs },
  trade: billsToCustomers(),
  seeds: [2],
  length: 200,
});
