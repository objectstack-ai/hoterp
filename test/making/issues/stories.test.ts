import { tellMakingStories } from './storyteller';

// Few other movements, so there are many issues and returns. In these two they are also refused by rules 6, 8, 18, 107, 110, 113 and the roles.
tellMakingStories('Random issues and returns of materials agree with the second calculation', {
  making: ['issues', 'material returns'], kinds: { count: false, closing: false, transfer: false, issue: false }, seeds: [34, 9], length: 150,
});

// Rule 113 from both sides: returns that are dated too early, and issues that are reversed before what came back of them.
tellMakingStories('Random reversals of issues of which something came back agree with the second calculation', {
  making: ['issues', 'material returns'], backTooEarly: true, kinds: { count: false, closing: false, transfer: false, issue: false }, seeds: [1, 5], length: 150,
});
