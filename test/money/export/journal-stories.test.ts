import { costActs, inCosts } from '../../costs/story-acts';
import { countingActs } from '../../counts/acts';
import { tellStories } from '../../movements/storyteller';
import { goodsActs } from '../../orders/goods/story-acts';
import { returnActs } from '../../orders/returns/story-acts';
import { orderActs } from '../../orders/storyteller';
import { reverse } from '../../reverse/reversing';
import { billActs, billsOfBothSides, paymentActs } from '../storyteller';
import { journalActs, journalCosts, withJournals } from './story-acts';

// 4 has a credit for goods sent back whose tax is a cost.
tellStories('The cost journals of random bills, goods and cost entries agree with the second calculation', {
  kinds: { count: true, reversal: true },
  acts: { reverse, ...countingActs, ...orderActs, ...goodsActs, ...returnActs, ...billActs, ...paymentActs, ...costActs, ...journalActs },
  trade: withJournals(inCosts(billsOfBothSides({ credits: true, payments: true, matching: true }))),
  costs: journalCosts(),
  seeds: [165, 95, 4],
  length: 200,
});
