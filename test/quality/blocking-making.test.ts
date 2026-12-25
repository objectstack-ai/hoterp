import { tellMakingStories } from '../making/issues/storyteller';

// Rule 215 of docs/stages/06-quality/design.md, against the second calculation: a blocked batch is not issued to a work order and not filled in, and what of it was issued comes back.
// In 60 eight more steps are refused because of it than without; in 48 three materials are reserved where some of the item is blocked.
tellMakingStories('Issues and returns of materials while batches are blocked and unblocked agree with the second calculation', {
  making: ['issues', 'material returns'], kinds: { count: false, closing: false, transfer: false, issue: false }, seeds: [60, 48], length: 120, blocking: true,
});
