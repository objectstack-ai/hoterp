import { tellMakingStories } from '../making/issues/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs, trade } from '../orders/storyteller';
import { costActs, costs } from './story-acts';

tellMakingStories('What products cost agrees with the second calculation on every day', {
  kinds: { count: true, reversal: true },
  making: ['issues', 'material returns', 'reports'],
  acts: { ...orderActs, ...goodsActs, ...returnActs, ...costActs },
  trade: trade(),
  costs: costs(),
  productCosts: true,
  seeds: [1],
  length: 200,
});
