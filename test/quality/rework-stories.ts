import { tellMakingStories } from '../making/issues/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs, trade } from '../orders/storyteller';
import { heldQuality, holdActs } from './held-story-acts';
import { inspectionActs } from './story-acts';

// Rules 213 and 214 of docs/stages/06-quality/design.md, against the second calculation. The seeds were chosen for the drafts of *Rework* that are posted and reversed in them. Nothing is
// made in these stories: pieces have stories of their own in ./workshop. Each long story has a file of its own, so that they run beside each other.
const REWORK = { making: ['issues', 'material returns'] as ('issues' | 'material returns')[], kinds: { count: false, closing: false, transfer: false }, quality: heldQuality({ plans: false }) };
const { 'share out': _, ...ordering } = { ...orderActs, ...goodsActs, ...returnActs };

/** Goods of *Rework* come back too, and are held again. The switch of the second calculation presses *Return* on their orders, posts and reverses, and tries what is refused. */
const BACK = { ...REWORK, quality: heldQuality({ plans: false, 'back from the workshop': true }) };

export const tellBackFromReworkStories = (...seeds: number[]) =>
  tellMakingStories('Random reworks whose goods come back agree with the second calculation', { ...BACK, acts: { ...inspectionActs, ...holdActs }, seeds, length: 160 });

/** The same between sales, purchases and returns to suppliers. */
export const tellBackFromReworkOrderStories = (...seeds: number[]) =>
  tellMakingStories('Random reworks whose goods come back, between sales and purchases, agree with the second calculation', {
    ...BACK, trade: trade(), acts: { ...ordering, ...inspectionActs, ...holdActs }, seeds, length: 250,
  });

export const tellReworkStories = (...seeds: number[]) =>
  tellMakingStories('Random holds, reworks and issues of materials agree with the second calculation', { ...REWORK, acts: { ...inspectionActs, ...holdActs }, seeds, length: 160 });

/** Here the held goods were bought, so *Return to Supplier* and *Rework* share a hold, and sales orders and materials wait for the same goods. */
export const tellReworkOrderStories = (...seeds: number[]) =>
  tellMakingStories('Random reworks between sales, purchases and returns agree with the second calculation', {
    ...REWORK, trade: trade(), acts: { ...ordering, ...inspectionActs, ...holdActs }, seeds, length: 250,
  });
