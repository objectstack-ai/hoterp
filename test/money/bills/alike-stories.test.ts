import { reverse } from '../../reverse/reversing';
import { tellStories } from '../../movements/storyteller';
import { goodsActs } from '../../orders/goods/story-acts';
import { returnActs } from '../../orders/returns/story-acts';
import { orderActs } from '../../orders/storyteller';
import { billActs, billsOfBothSides, paymentActs } from '../storyteller';

// Of the first 8 seeds, 5 has the most of it: a number that is alike is refused, *Another Paper* is ticked, and more was billed than is here or still to come.
tellStories('Suppliers whose papers have numbers that are alike are asked about as the second calculation has it', {
  kinds: { reversal: true },
  acts: { reverse, ...orderActs, ...goodsActs, ...returnActs, ...billActs, ...paymentActs },
  trade: billsOfBothSides({ credits: true, 'alike numbers': true }),
  seeds: [5],
  length: 200,
});
