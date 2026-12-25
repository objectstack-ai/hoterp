import { reverse } from '../../reverse/reversing';
import { tellStories } from '../../movements/storyteller';
import { goodsActs } from '../../orders/goods/story-acts';
import { returnActs } from '../../orders/returns/story-acts';
import { orderActs } from '../../orders/storyteller';
import { billActs, billsOfBothSides } from '../storyteller';

tellStories('Random orders, receipts, returns, bills and credits of both sides agree with the second calculation', {
  kinds: { reversal: true },
  acts: { reverse, ...orderActs, ...goodsActs, ...returnActs, ...billActs },
  trade: billsOfBothSides({ credits: true }),
  seeds: [1, 2],
  length: 200,
});
