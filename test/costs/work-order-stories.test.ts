import { tellMakingStories } from '../making/issues/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs, trade } from '../orders/storyteller';
import { costActs, costs } from './story-acts';

tellMakingStories('What goods cost where work orders use them and bring some back agrees with the second calculation on every day', {
  kinds: { count: true, reversal: true },
  making: ['issues', 'material returns', 'reports'],
  acts: { ...orderActs, ...goodsActs, ...returnActs, ...costActs },
  trade: trade(),
  costs: costs(),
  productCosts: true,
  // In each of these some comes back on a later day, at a time when the average of the item is another one. In most stories the two are the same, and a mistake would not show.
  seeds: [2, 7, 13],
  length: 200,
});
