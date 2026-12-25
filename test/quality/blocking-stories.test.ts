import { fillBatches } from '../batches/acts';
import { countingActs } from '../counts/acts';
import { tellStories } from '../movements/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs, trade } from '../orders/storyteller';
import { reverse } from '../reverse/reversing';

// Rule 215 of docs/stages/06-quality/design.md, against the second calculation: what is refused, filled in, reserved, delivered and shared out while batches are blocked.
// The seeds were chosen for how much is refused in them because a batch is blocked: movements, reversals and deliveries, and what a count then finds.
tellStories('Movements, counts and Fill in Batches while batches are blocked and unblocked agree with the second calculation', {
  kinds: { count: true, reversal: true, 'fill batches': true },
  acts: { ...countingActs, 'fill batches': fillBatches, reverse },
  blocking: true,
  seeds: [7, 14],
});

tellStories('Orders, receipts, deliveries and returns while batches are blocked and unblocked agree with the second calculation', {
  kinds: { count: true, reversal: true, 'fill batches': true },
  acts: { reverse, ...countingActs, 'fill batches': fillBatches, ...orderActs, ...goodsActs, ...returnActs },
  trade: trade(),
  blocking: true,
  seeds: [30, 35],
});
