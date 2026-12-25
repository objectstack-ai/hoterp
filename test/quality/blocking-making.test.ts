import { tellMakingStories } from '../making/issues/storyteller';

// Rule 215 of docs/stages/06-quality/design.md, against the second calculation: a blocked batch is not issued to a work order and not filled in, and what of it was issued comes back.
// In these two many issues are refused because of it.
tellMakingStories('Issues and returns of materials while batches are blocked and unblocked agree with the second calculation', {
  making: ['issues', 'material returns'], kinds: { count: false, closing: false, transfer: false, issue: false }, seeds: [4, 103], length: 150, blocking: true,
});
