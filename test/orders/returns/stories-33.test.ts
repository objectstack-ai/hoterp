import { tellStories } from '../../movements/storyteller';
import { reverse } from '../../reverse/reversing';
import { goodsActs } from '../goods/story-acts';
import { orderActs, trade } from '../storyteller';
import { returnActs } from './story-acts';

// Beside `stories.test.ts`, so that CI can run the two at the same time.
// The seeds were chosen for how many returns are in them, with replacements and reversals.
tellStories('Random orders, receipts, deliveries and returns between random movements agree with the second calculation', {
  kinds: { reversal: true, closing: false, 'next day': false },
  acts: { reverse, ...orderActs, ...goodsActs, ...returnActs },
  trade: trade(),
  seeds: [33],
  length: 200,
});
