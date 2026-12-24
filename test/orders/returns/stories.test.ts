import { fillBatches } from '../../batches/acts';
import { countingActs } from '../../counts/acts';
import { tellStories } from '../../movements/storyteller';
import { reverse } from '../../reverse/reversing';
import { goodsActs } from '../goods/story-acts';
import { orderActs, trade } from '../storyteller';
import { returnActs } from './story-acts';

// The seeds were chosen for how many returns are in them, with replacements and reversals.
tellStories('Random orders, receipts, deliveries and returns between random movements agree with the second calculation', {
  kinds: { reversal: true, closing: false, 'next day': false },
  acts: { reverse, ...orderActs, ...goodsActs, ...returnActs },
  trade: trade(),
  seeds: [19, 33],
  length: 200,
});

tellStories('Random returns over several days, with counts and closings, agree with the second calculation', {
  kinds: { count: true, reversal: true, 'fill batches': true },
  acts: { reverse, ...countingActs, 'fill batches': fillBatches, ...orderActs, ...goodsActs, ...returnActs },
  trade: trade(),
  seeds: [27, 37],
});
