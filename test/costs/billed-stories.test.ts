import { countingActs } from '../counts/acts';
import { billActs, billsOfBothSides, paymentActs } from '../money/storyteller';
import { tellStories } from '../movements/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs } from '../orders/storyteller';
import { reverse } from '../reverse/reversing';
import { costActs, costs, inCosts } from './story-acts';

// 939 has a line that is credited short while the costing job runs three times, which hardly any story has, and 120 has many credits to customers.
tellStories('What bills to customers and their credits earn in random stories agrees with the second calculation, line by line', {
  kinds: { count: true, reversal: true },
  acts: { reverse, ...countingActs, ...orderActs, ...goodsActs, ...returnActs, ...billActs, ...paymentActs, ...costActs },
  trade: inCosts(billsOfBothSides({ credits: true })),
  costs: costs({}, true),
  seeds: [120, 939],
  length: 250,
});
