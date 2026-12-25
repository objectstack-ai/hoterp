import { fillBatches } from '../../batches/acts';
import { countingActs } from '../../counts/acts';
import { tellStories } from '../../movements/storyteller';
import { reverse } from '../../reverse/reversing';
import { goodsActs } from '../goods/story-acts';
import { orderActs, trade } from '../storyteller';

// Rule 266 of docs/stages/05/design.md. Four times Confirm or the job passes over what it would have reserved, and from then on nearly every step finds
// other stock reserved. The stories without the setting: stories.test.ts.
tellStories('Random orders that reserve at most three days ahead agree with the second calculation', {
  kinds: { count: true, reversal: true, 'fill batches': true },
  acts: { reverse, ...countingActs, 'fill batches': fillBatches, ...orderActs, ...goodsActs },
  trade: trade({ returns: false }),
  seeds: [134], length: 200, ahead: 3,
});
