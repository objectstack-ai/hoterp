import { reverse } from '../../reverse/reversing';
import { tellStories } from '../../movements/storyteller';
import { goodsActs } from '../../orders/goods/story-acts';
import { returnActs } from '../../orders/returns/story-acts';
import { orderActs } from '../../orders/storyteller';
import { billActs, billsOfBothSides, paymentActs } from '../storyteller';

// As supplier-stories.test.ts, in a file of its own for the machines of CI.
tellStories('Random orders, receipts, returns, bills, credits and payments of both sides agree with the second calculation, seed 9', {
  kinds: { reversal: true },
  acts: { reverse, ...orderActs, ...goodsActs, ...returnActs, ...billActs, ...paymentActs },
  trade: billsOfBothSides({ credits: true, payments: true, matching: true }),
  seeds: [9],
  length: 200,
});
