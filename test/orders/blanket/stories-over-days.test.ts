import { tellStories } from '../../movements/storyteller';
import { reverse } from '../../reverse/reversing';
import { goodsActs } from '../goods/story-acts';
import { returnActs } from '../returns/story-acts';
import { orderActs } from '../storyteller';
import { blanketActs, tradeWithBlankets } from './storyteller';

// Beside `stories.test.ts`, so that CI can run the two at the same time.
tellStories('Random blanket orders over several days, whose periods begin and end, agree with the second calculation', {
  kinds: { reversal: true, closing: false },
  acts: { reverse, ...orderActs, ...goodsActs, ...returnActs, ...blanketActs },
  trade: tradeWithBlankets(),
  seeds: [15],
  length: 200,
});
