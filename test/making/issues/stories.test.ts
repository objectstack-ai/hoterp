import { tellMakingStories } from './storyteller';

// Few other movements, so there are many issues and returns. In these two they are also refused by rules 6, 8, 18, 107, 110, 113 and the roles.
tellMakingStories('Random issues and returns of materials agree with the second calculation', {
  making: ['issues', 'material returns'], kinds: { count: false, closing: false, transfer: false, issue: false }, seeds: [34, 59], length: 150,
});
