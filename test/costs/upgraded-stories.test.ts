import { tellStories } from '../movements/storyteller';
import { countingActs } from '../counts/acts';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs, trade } from '../orders/storyteller';
import { reverse } from '../reverse/reversing';
import { closing, costActs, upgraded } from './story-acts';

tellStories('The first valuation of what random stories moved before agrees with the second calculation', {
  kinds: { count: true, reversal: true },
  acts: { reverse, ...countingActs, ...orderActs, ...goodsActs, ...returnActs, ...costActs },
  trade: { ...trade(), follow: closing },
  costs: upgraded(),
  seeds: [1],
  length: 200,
});
