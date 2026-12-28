import { tellStories } from '../../movements/storyteller';
import { reverse } from '../../reverse/reversing';
import { goodsActs } from '../goods/story-acts';
import { returnActs } from '../returns/story-acts';
import { orderActs } from '../storyteller';
import { blanketActs, tradeWithBlankets } from './storyteller';

// Of 17 seeds that agree, these two found a mistake each.
tellStories('Random blanket orders, and orders that are taken from them, agree with the second calculation', {
  kinds: { reversal: true, closing: false, 'next day': false },
  acts: { reverse, ...orderActs, ...goodsActs, ...returnActs, ...blanketActs },
  trade: tradeWithBlankets(),
  seeds: [3, 10],
  length: 200,
});
