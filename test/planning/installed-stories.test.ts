import { tellMakingStories } from '../making/issues/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs, trade } from '../orders/storyteller';
import { whenAsked } from './story-plans';

const { 'share out': _, ...acts } = { ...orderActs, ...goodsActs, ...returnActs };

// The plan is calculated out of whatever sales, purchases, work orders and stock the people of the story have brought about by then. In 122 there are up to 16 purchase order lines, 8 sales and 4 work orders.
tellMakingStories('A plan in the middle of random sales, purchases and production agrees with the second calculation', {
  making: ['issues', 'material returns', 'reports', 'report anyway'], trade: trade(), acts, seeds: [122], length: 250, meanwhile: whenAsked(25),
});
