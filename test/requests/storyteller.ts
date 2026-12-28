import { tellStories, type Trade } from '../movements/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs } from '../orders/storyteller';
import { reverse } from '../reverse/reversing';
import { requestActs, requesting } from './story-acts';

/** Random stories with requests between orders, receipts, deliveries and returns. Each seed is a test file of its own, so that they are told beside each other. */
export const tellRequestStory = (seed: number, more: Pick<Trade, 'halfPieces' | 'warehouseForLines'> = {}) => tellStories('Random purchase requests between orders, receipts, deliveries and returns agree with the second calculation', {
  kinds: { reversal: true, closing: false, 'next day': false },
  acts: { reverse, ...orderActs, ...goodsActs, ...returnActs, ...requestActs },
  trade: { ...requesting(), ...more },
  seeds: [seed],
  length: 200,
});
