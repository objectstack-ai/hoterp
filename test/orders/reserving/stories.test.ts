import { fillBatches } from '../../batches/acts';
import { countingActs } from '../../counts/acts';
import { tellStories } from '../../movements/storyteller';
import { reverse } from '../../reverse/reversing';
import { goodsActs } from '../goods/story-acts';
import { orderActs, trade } from '../storyteller';

// In 83 the job runs five times and more is reserved than can be used for half of the story. In 159 it runs six times and three of them serve somebody.
tellStories('Random orders whose goods are shared out agree with the second calculation', {
  kinds: { count: true, reversal: true, 'fill batches': true },
  acts: { reverse, ...countingActs, 'fill batches': fillBatches, ...orderActs, ...goodsActs },
  trade: trade({ returns: false }),
  seeds: [83, 159],
});
