import { tellStories } from '../../movements/storyteller';
import { reverse } from '../../reverse/reversing';
import { orderActs, trade } from '../storyteller';
import { goodsActs } from './story-acts';

// Returns are told by the card that builds them. In these two almost every refusal of a receipt, a delivery and an issue comes up.
tellStories('Random orders, receipts and deliveries between random movements agree with the second calculation', {
  kinds: { reversal: true, closing: false, 'next day': false },
  acts: { reverse, ...orderActs, ...goodsActs },
  trade: trade({ returns: false }),
  seeds: [2, 10],
  length: 200,
});
