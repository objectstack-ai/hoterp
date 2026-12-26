import { tellMakingStories } from '../making/issues/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs, trade } from '../orders/storyteller';
import { whenAsked } from './story-plans';

const { 'share out': _, ...acts } = { ...orderActs, ...goodsActs, ...returnActs };

// Rules 263 to 265. Whenever the plan has been compared, some of its suggestions are accepted in both, at once or after more has happened, and it is compared what was accepted, what was left alone and why, what the drafts hold and that every other suggestion is as it was. After the next run both agree again.
tellMakingStories('Accepting in the middle of random sales, purchases and production agrees with the second calculation', {
  making: ['issues', 'material returns', 'reports', 'report anyway'], trade: trade(), acts, seeds: [124], length: 250, meanwhile: whenAsked(25, { accepting: 1 }),
});
