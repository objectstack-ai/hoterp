import { tellMakingStories } from '../making/issues/storyteller';
import { shelfStory } from '../oracle/shelves-story';
import { quality } from '../quality/story-acts';
import { forgetShelves, leftOut, sameOnShelves, shelfStoryActs } from './story-acts';

// Part 7E of docs/stages/07/design.md, step by step against test/oracle. More of them: `STORIES=20 FROM_SEED=400`, and longer ones with `LENGTH=200`. What is left out: `leftOut` in ./story-acts.ts.
tellMakingStories('Random stories of a warehouse with shelves agree with the second calculation', {
  seeds: [1, 2, 3], length: Number(process.env.LENGTH ?? 80), making: ['reports'], quality: quality(), acts: shelfStoryActs,
  shelves: { tell: shelfStory, skip: leftOut, begin: forgetShelves, same: sameOnShelves },
});
