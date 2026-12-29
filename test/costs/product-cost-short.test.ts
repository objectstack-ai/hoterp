import { productCostStory, workshopWorld } from '../oracle/product-cost-story';
import { tellMakingStories } from '../making/issues/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs, trade } from '../orders/storyteller';
import { costActs, costs } from './story-acts';

tellMakingStories('Orders that use what others made, and what comes back, agree with the second calculation', {
  making: ['issues', 'material returns', 'reports'],
  acts: { ...orderActs, ...goodsActs, ...returnActs, ...costActs },
  trade: trade(),
  costs: costs(),
  productCosts: true,
  tale: { steps: ({ seed, today }) => productCostStory({ seed, today, conversions: false }), world: workshopWorld },
  // What is undone beside a circle (43, 51) and where everything goes back (48); an order that is finished and had made nothing (308); a report that is reversed before its order is released again (352, 361).
  seeds: [43, 48, 51, 308, 352, 361],
  length: 0,
});
