import { goodsActs } from '../../orders/goods/story-acts';
import { returnActs } from '../../orders/returns/story-acts';
import { orderActs, trade } from '../../orders/storyteller';
import { tellMakingStories } from '../issues/storyteller';

const { 'share out': _, ...acts } = { ...orderActs, ...goodsActs, ...returnActs };

// Sales orders and materials wait in one queue, and work orders and purchase orders bring goods for both. In 122 five reports reserve what they make, and two
// reversals take it back; in 105 a receipt reserves for a material, and most postings use what is reserved.
tellMakingStories('Random sales, purchases and production between counts and movements agree with the second calculation', {
  making: ['issues', 'material returns', 'reports', 'report anyway'], trade: trade(), acts, seeds: [122, 105], length: 250,
});
