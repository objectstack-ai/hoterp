import { reverse } from '../../reverse/reversing';
import { tellStories } from '../../movements/storyteller';
import { goodsActs } from '../../orders/goods/story-acts';
import { returnActs } from '../../orders/returns/story-acts';
import { orderActs } from '../../orders/storyteller';
import { billActs, billsOfBothSides, paymentActs } from '../storyteller';
import { exportActs, withExports } from './story-acts';

tellStories('Random bills, credits, payments and matches of both sides are exported as the second calculation has it', {
  kinds: { reversal: true },
  acts: { reverse, ...orderActs, ...goodsActs, ...returnActs, ...billActs, ...paymentActs, ...exportActs },
  trade: withExports(billsOfBothSides({ credits: true, payments: true, matching: true, exports: true })),
  seeds: [130, 14],
  length: 200,
});
