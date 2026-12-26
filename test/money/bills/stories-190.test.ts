import { reverse } from '../../reverse/reversing';
import { tellStories } from '../../movements/storyteller';
import { goodsActs } from '../../orders/goods/story-acts';
import { returnActs } from '../../orders/returns/story-acts';
import { orderActs } from '../../orders/storyteller';
import { billActs, billsToCustomers, paymentActs } from '../storyteller';

// As stories.test.ts, in a file of its own for the machines of CI: here a payment is reversed, and an opening amount is brought over.
tellStories('Random orders, deliveries, returns, bills and credits to customers and their payments agree with the second calculation, seed 190', {
  kinds: { reversal: true },
  acts: { reverse, ...orderActs, ...goodsActs, ...returnActs, ...billActs, ...paymentActs },
  trade: billsToCustomers({ credits: true, payments: true, matching: true }),
  seeds: [190],
  length: 200,
});
