import { ReverseMovement } from '../../src/actions/reverse-movement.action';
import { refusedWith, tellStories } from '../movements/storyteller';

tellStories('Random reversals come out as the second calculation has them', {
  kinds: { reversal: true },
  acts: {
    async reverse({ movement, as, date, by }, { room, documents }) {
      const { id } = documents.get(movement)!;
      const answer = await room.call(by, 'POST', `/actions/erp_stock_movement/erp_reverse_movement/${id}`, { params: { movement_date: date } });
      if (answer.ok) documents.set(as, { id: answer.data.id, whole: true });
      // A story also has a clerk try it.
      return refusedWith(answer, [...Object.keys(ReverseMovement.refusals!), 'PERMISSION_DENIED']);
    },
  },
});
