import { reverse } from '../../reverse/reversing';
import { tellStories } from '../../movements/storyteller';
import { goodsActs } from '../../orders/goods/story-acts';
import { returnActs } from '../../orders/returns/story-acts';
import { orderActs } from '../../orders/storyteller';
import { billActs, billsToCustomers, paymentActs } from '../storyteller';

// Every step goes through the buttons of the app, credits with their matches as well (rule 58). Few of the steps are payments, so this is a seed whose story has some, with a match, an Undo, a reversal
// and a write-off. stories-190.test.ts has another. ../stories.test.ts has many payments, on both sides, and gets the bills ready-made.
tellStories('Random orders, deliveries, returns, bills and credits to customers and their payments agree with the second calculation', {
  kinds: { reversal: true },
  acts: { reverse, ...orderActs, ...goodsActs, ...returnActs, ...billActs, ...paymentActs },
  trade: billsToCustomers({ credits: true, payments: true, matching: true }),
  seeds: [136],
  length: 200,
});
