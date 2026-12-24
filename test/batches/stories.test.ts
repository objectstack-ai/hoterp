import { FillInBatches } from '../../src/actions/fill-in-batches.action';
import { refusedWith, tellStories } from '../movements/storyteller';
import { fillingIn } from './filling-in';

// What Fill in batches made of a draft shows in the ledger rows once it is posted: batch, quantity and line number of each.
tellStories('Random movements with Fill in batches come out as the second calculation has them', {
  kinds: { 'fill batches': true },
  acts: {
    'fill batches': async ({ movement, by }, { room, documents }) =>
      refusedWith(await fillingIn(room).fill(documents.get(movement)!.id, by), Object.keys(FillInBatches.refusals!)),
  },
});
