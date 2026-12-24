import { FillInBatches } from '../../src/actions/fill-in-batches.action';
import { ReverseMovement } from '../../src/actions/reverse-movement.action';
import { refusedWith, tellStories } from '../movements/storyteller';
import { reversing } from '../reverse/reversing';
import { fillingIn } from './filling-in';

// What Fill in batches made of a draft shows in the ledger rows once it is posted: batch, quantity and line number of each. Reversals
// are told too, because the day a batch first came in counts a receipt that was reversed, and what a reversal put back.
tellStories('Random movements with Fill in batches and reversals come out as the second calculation has them', {
  kinds: { 'fill batches': true, reversal: true },
  acts: {
    'fill batches': async ({ movement, by }, { room, documents }) =>
      refusedWith(await fillingIn(room).fill(documents.get(movement)!.id, by), Object.keys(FillInBatches.refusals!)),
    async reverse({ movement, as, date, by }, { room, documents }) {
      const answer = await reversing(room).reverse(documents.get(movement)!.id, { movement_date: date }, by);
      if (answer.ok) documents.set(as, { id: answer.data.id, whole: true });
      // A story also has a clerk try it.
      return refusedWith(answer, [...Object.keys(ReverseMovement.refusals!), 'PERMISSION_DENIED']);
    },
  },
});
