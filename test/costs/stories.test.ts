import { tellStories } from '../movements/storyteller';
import { countingActs } from '../counts/acts';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs, trade } from '../orders/storyteller';
import { reverse } from '../reverse/reversing';
import { costActs, costs } from './story-acts';

tellStories('What goods cost in random stories agrees with the second calculation on every day', {
  kinds: { count: true, reversal: true },
  acts: { reverse, ...countingActs, ...orderActs, ...goodsActs, ...returnActs, ...costActs },
  trade: trade(),
  costs: costs(),
  seeds: [5, 16],
  length: 200,
});
