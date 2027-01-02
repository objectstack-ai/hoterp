import { countingActs } from '../counts/acts';
import { costActs, costs, inCosts } from '../costs/story-acts';
import { billActs, billsOfBothSides, paymentActs } from '../money/storyteller';
import { tellStories } from '../movements/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs } from '../orders/storyteller';
import { reverse } from '../reverse/reversing';
import { correctActs, corrections, expectMet } from './story-acts';

tellStories('What goods cost after their documents were corrected agrees with the second calculation', {
  kinds: { count: true, reversal: true },
  acts: { reverse, ...countingActs, ...orderActs, ...goodsActs, ...returnActs, ...billActs, ...paymentActs, ...costActs, ...correctActs },
  trade: inCosts(billsOfBothSides({ credits: true, payments: true, matching: true })),
  costs: costs({}, true),
  corrections,
  seeds: [3, 5], // in 3 a cost entry names what is corrected, and in 5 goods have left since
  length: 200,
});
expectMet('cost entries', 'erp_stock_movement', 'erp_purchase_receipt');
