import { goodsActs } from '../../orders/goods/story-acts';
import { returnActs } from '../../orders/returns/story-acts';
import { orderActs, trade } from '../../orders/storyteller';
import { tellMakingStories } from '../issues/storyteller';

const { 'share out': _, ...acts } = { ...orderActs, ...goodsActs, ...returnActs };

// Beside `stories.test.ts`, so that CI can run the two at the same time. In this one a service on a material issue is refused when it is saved.
tellMakingStories('Random sales, purchases and production agree with the second calculation', {
  making: ['issues', 'material returns', 'reports', 'report anyway'], trade: trade(), acts, seeds: [350], length: 250,
});
