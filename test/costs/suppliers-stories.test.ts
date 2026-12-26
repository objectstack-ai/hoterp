import { countingActs } from '../counts/acts';
import { billActs, billsOfBothSides, paymentActs } from '../money/storyteller';
import { tellStories } from '../movements/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs } from '../orders/storyteller';
import { reverse } from '../reverse/reversing';
import { costActs, costs, inCosts } from './story-acts';

// Of the first 60 seeds, 22 has the most of what comes together here: freight from the lines of bills, credits of these, and reversals of bills, credits and entries.
tellStories('What goods cost in random stories with bills and credits of suppliers agrees with the second calculation on every day', {
  kinds: { count: true, reversal: true },
  acts: { reverse, ...countingActs, ...orderActs, ...goodsActs, ...returnActs, ...billActs, ...paymentActs, ...costActs },
  trade: inCosts(billsOfBothSides({ credits: true })),
  costs: costs({}, true),
  seeds: [22],
  length: Number(process.env.LENGTH ?? 300),
});
