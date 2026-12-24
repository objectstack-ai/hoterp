import { fillBatches } from '../../batches/acts';
import { countingActs } from '../../counts/acts';
import { tellStories } from '../../movements/storyteller';
import { reverse } from '../../reverse/reversing';
import { orderActs, trade } from '../storyteller';
import { goodsActs } from './story-acts';

tellStories('Random orders, receipts and deliveries over several days, with counts and closings, agree with the second calculation', {
  kinds: { count: true, reversal: true, 'fill batches': true },
  acts: { reverse, ...countingActs, 'fill batches': fillBatches, ...orderActs, ...goodsActs },
  trade: trade({ returns: false }),
  seeds: [12, 22],
});
