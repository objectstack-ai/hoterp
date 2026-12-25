import { goodsActs } from '../../orders/goods/story-acts';
import { returnActs } from '../../orders/returns/story-acts';
import { orderActs, trade } from '../../orders/storyteller';
import { tellMakingStories } from '../issues/storyteller';

const { 'share out': _, ...acts } = { ...orderActs, ...goodsActs, ...returnActs };

// Beside `stories.test.ts`, so that CI can run the two at the same time. Here goods are received for a purchase order that *Order* made with several
// lines.
tellMakingStories('Random sales, purchases and production agree with the second calculation', {
  making: ['issues', 'material returns', 'reports', 'report anyway'], trade: trade(), acts, seeds: [295], length: 250,
});
