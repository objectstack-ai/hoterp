import { reverse } from '../../reverse/reversing';
import { tellStories } from '../../movements/storyteller';
import { goodsActs } from '../../orders/goods/story-acts';
import { returnActs } from '../../orders/returns/story-acts';
import { orderActs } from '../../orders/storyteller';
import { billActs, billsOfBothSides, paymentActs } from '../storyteller';

// This one and supplier-stories-9.test.ts have the most of what comes together on a supplier's side: accepted differences, credits, payments, one of them reversed, matches and what is undone.
tellStories('Random orders, receipts, returns, bills, credits and payments of both sides agree with the second calculation', {
  kinds: { reversal: true },
  acts: { reverse, ...orderActs, ...goodsActs, ...returnActs, ...billActs, ...paymentActs },
  trade: billsOfBothSides({ credits: true, payments: true, matching: true }),
  seeds: [3],
  length: 200,
});
