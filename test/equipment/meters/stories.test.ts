import { tellStoriesOfMeters } from './stories';

/** How many stories, from which seed and of how many days: `STORIES=10 FROM_SEED=100 DAYS=365 pnpm vitest run test/equipment/meters/stories.test.ts` tells others. */
tellStoriesOfMeters(Array.from({ length: Number(process.env.STORIES ?? 1) }, (_, i) => Number(process.env.FROM_SEED ?? 1) + i));
