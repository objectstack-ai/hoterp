import { tellMakingStories } from '../making/issues/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs } from '../orders/storyteller';
import { requestActs, requesting } from '../requests/story-acts';
import { planBoth } from './story-plans';

process.env.OS_AUTOMATION_SCHEDULED_WORK_ENABLED = 'true'; // without it no job runs; the deployment files set it

const { 'share out': _, ...acts } = { ...orderActs, ...goodsActs, ...returnActs, ...requestActs };

// Every 25 steps the plan is calculated out of whatever sales, purchases, requests, work orders and stock the people of the story have brought about by then.
tellMakingStories('A plan in the middle of random sales, purchases, requests and production agrees with the second calculation', {
  making: ['issues', 'material returns', 'reports', 'report anyway'], trade: requesting(), acts, seeds: [122], length: 250,
  meanwhile: {
    everySteps: 25,
    look: async (stage, model, places) => {
      const read = await planBoth(stage, model, places);
      if (process.env.STORIES) console.log(read);
    },
  },
});
