import { tellMakingStories } from '../making/issues/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs, trade } from '../orders/storyteller';

// Rule 215 of docs/stages/06-quality/design.md, against the second calculation: a blocked batch is not issued to a work order and not filled in, and what of it was issued comes back.
// In 60 eight more steps are refused because of it than without; in 48 three materials are reserved where some of the item is blocked.
tellMakingStories('Issues and returns of materials while batches are blocked and unblocked agree with the second calculation', {
  making: ['issues', 'material returns'], kinds: { count: false, closing: false, transfer: false, issue: false }, seeds: [60, 48], length: 120, blocking: true,
});

// Sales orders and work orders reserve what is not blocked, from receipts and from reports too, and share it out: rules 124 to 126 of docs/stages/04/design.md. In 54 four
// materials are reserved where some of the item is blocked, and in 56 seven more steps are refused than without.
const { 'share out': _, ...acts } = { ...orderActs, ...goodsActs, ...returnActs };
tellMakingStories('Sales, purchases and production that reserve while batches are blocked and unblocked agree with the second calculation', {
  making: ['issues', 'material returns', 'reports', 'report anyway'], trade: trade(), acts, seeds: [54, 56], length: 200, blocking: true,
});
