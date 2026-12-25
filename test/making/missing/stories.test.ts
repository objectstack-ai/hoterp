import { goodsActs } from '../../orders/goods/story-acts';
import { returnActs } from '../../orders/returns/story-acts';
import { orderActs } from '../../orders/storyteller';
import { requestActs, requesting } from '../../requests/story-acts';
import { tellMakingStories } from '../issues/storyteller';
import { makingMissing, plannerWrites } from './story-acts';

const { 'share out': _, ...acts } = { ...orderActs, ...goodsActs, ...returnActs, ...requestActs };
const trade = requesting();

tellMakingStories('Random work orders for what is missing and what is low agree with the second calculation', {
  making: ['issues', 'material returns', 'reports', 'report anyway'], acts, makeMissing: makingMissing(), seeds: [50, 141], length: 250,
  trade: {
    ...trade,
    prepare: async (room, ...others) => {
      await trade.prepare(room, ...others);
      await plannerWrites(room);
    },
  },
});
