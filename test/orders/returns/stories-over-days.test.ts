import { fillBatches } from '../../batches/acts';
import { countingActs } from '../../counts/acts';
import { tellStories } from '../../movements/storyteller';
import { reverse } from '../../reverse/reversing';
import { goodsActs } from '../goods/story-acts';
import { orderActs, trade } from '../storyteller';
import { returnActs } from './story-acts';

// Beside `stories.test.ts`, so that CI can run the two at the same time. The seeds were chosen as there.
tellStories('Random returns over several days, with counts and closings, agree with the second calculation', {
  kinds: { count: true, reversal: true, 'fill batches': true },
  acts: { reverse, ...countingActs, 'fill batches': fillBatches, ...orderActs, ...goodsActs, ...returnActs },
  trade: trade(),
  seeds: [27, 37],
});
