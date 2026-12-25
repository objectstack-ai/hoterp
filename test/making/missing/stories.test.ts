import { goodsActs } from '../../orders/goods/story-acts';
import { returnActs } from '../../orders/returns/story-acts';
import { orderActs } from '../../orders/storyteller';
import { requestActs, requesting } from '../../requests/story-acts';
import { tellMakingStories } from '../issues/storyteller';
import { makingMissing, plannerWrites } from './story-acts';

const { 'share out': _, ...acts } = { ...orderActs, ...goodsActs, ...returnActs, ...requestActs };
const trade = requesting();

// One story in CI, because it takes four minutes. Seeds 1, 2, 50, 70 and 141 agree too. 27 fails for its names alone: *Fill in Batches* goes by batch number at last, and the second
// calculation calls the batch of an order 000002 where the app calls it WO-000002.
tellMakingStories('Random work orders for what is missing and what is low agree with the second calculation', {
  making: ['issues', 'material returns', 'reports', 'report anyway'], acts, makeMissing: makingMissing(), seeds: [50], length: 250,
  trade: {
    ...trade,
    prepare: async (room, ...others) => {
      await trade.prepare(room, ...others);
      await plannerWrites(room);
    },
  },
});
