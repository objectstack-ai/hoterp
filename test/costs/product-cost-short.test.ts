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
  // Orders of a circle that the job meets in one run (15, 19, 21, 23, 31, 405, 409, 416, 417): each differs when an order knows of the reports of those after it. 23 is told after others, which the job remembers. 503: a finished order of a circle is settled anew before the next one has its turn. Many issues and reports without a Finish (45).
  // 6027: an order with nothing but its cost so far to be worked out closes no circle.
  // 2019, 2021: something goes back to the supplier on a day on which what a report made is left out, of a receipt of that day and of one before.
  seeds: [15, 19, 21, 23, 31, 45, 405, 409, 416, 417, 503, 2019, 2021, 6027],
  length: 0,
});
