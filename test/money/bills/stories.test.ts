import { reverse } from '../../reverse/reversing';
import { tellStories } from '../../movements/storyteller';
import { goodsActs } from '../../orders/goods/story-acts';
import { returnActs } from '../../orders/returns/story-acts';
import { orderActs } from '../../orders/storyteller';
import { billActs, billsToCustomers, paymentActs } from '../storyteller';

// Every step goes through the buttons of the app. Few of the steps are payments, so these two seeds are ones whose stories have some, with deposits that a bill uses, a payment that is reversed
// and a write-off. ../stories.test.ts has many payments, on both sides, and gets the bills ready-made.
tellStories('Random orders, deliveries, returns, bills to customers and their payments agree with the second calculation', {
  kinds: { reversal: true },
  acts: { reverse, ...orderActs, ...goodsActs, ...returnActs, ...billActs, ...paymentActs },
  trade: billsToCustomers({ payments: true, matching: true }),
  seeds: [2, 32],
  length: 200,
});
