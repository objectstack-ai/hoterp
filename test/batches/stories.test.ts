import { tellStories } from '../movements/storyteller';
import { reverse } from '../reverse/reversing';
import { fillBatches } from './acts';

// What Fill in batches made of a draft shows in the ledger rows once it is posted: batch, quantity and line number of each. Reversals
// are told too, because the day a batch first came in counts a receipt that was reversed, and what a reversal put back.
tellStories('Random movements with Fill in batches and reversals come out as the second calculation has them', {
  kinds: { 'fill batches': true, reversal: true },
  acts: { 'fill batches': fillBatches, reverse },
});
