import { countingActs } from '../counts/acts';
import { fillBatches } from '../batches/acts';
import { costs } from '../costs/story-acts';
import { tellMakingStories } from '../making/issues/storyteller';
import { orderActs, trade } from '../orders/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { conversionCosts, convertingActs, withConversions } from './story-acts';

tellMakingStories('Conversions among orders, work orders and counts agree with the second calculation on every day', {
  kinds: { count: true, reversal: true },
  making: ['issues', 'material returns', 'reports'],
  acts: { ...countingActs, 'fill batches': fillBatches, ...orderActs, ...goodsActs, ...returnActs, ...convertingActs },
  trade: withConversions(trade()),
  costs: conversionCosts(costs()),
  productCosts: true,
  seeds: [2, 9, 14],
  length: 200,
});
