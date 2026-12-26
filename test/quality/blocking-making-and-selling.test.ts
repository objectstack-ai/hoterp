import { tellMakingStories } from '../making/issues/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs, trade } from '../orders/storyteller';

// Beside `blocking-making.test.ts`, so that CI can run the two at the same time. Sales orders and work orders reserve what is not blocked, from receipts and from
// reports too, and share it out: rules 124 to 126 of docs/stages/04/design.md. In 54 four materials are reserved where some of the item is blocked, and in 56 seven more
// steps are refused than without.
const { 'share out': _, ...acts } = { ...orderActs, ...goodsActs, ...returnActs };
tellMakingStories('Sales, purchases and production that reserve while batches are blocked and unblocked agree with the second calculation', {
  making: ['issues', 'material returns', 'reports', 'report anyway'], trade: trade(), acts, seeds: [54, 56], length: 200, blocking: true,
});
