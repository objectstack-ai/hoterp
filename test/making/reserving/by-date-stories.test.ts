import { goodsActs } from '../../orders/goods/story-acts';
import { returnActs } from '../../orders/returns/story-acts';
import { orderActs, trade } from '../../orders/storyteller';
import { tellMakingStories } from '../issues/storyteller';

const { 'share out': _, ...acts } = { ...orderActs, ...goodsActs, ...returnActs };

// Rule 266 of docs/stages/05/design.md. Three times Release, Confirm or the job passes over what it would have reserved, and one run of the job serves it
// when its day has come near. The stories without the setting: stories.test.ts.
tellMakingStories('Random sales, purchases and production that reserve at most two days ahead agree with the second calculation', {
  making: ['issues', 'material returns', 'reports', 'report anyway'], trade: trade(), acts, seeds: [236], length: 250, ahead: 2,
});
