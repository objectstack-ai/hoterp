import { tellMakingStories } from '../making/issues/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs, trade } from '../orders/storyteller';
import { heldQuality, holdActs } from './held-story-acts';
import { inspectionActs } from './story-acts';

const { 'share out': _, ...ordering } = { ...orderActs, ...goodsActs, ...returnActs };
const REWORK = { making: ['issues', 'material returns'] as ('issues' | 'material returns')[], kinds: { count: false, closing: false, transfer: false }, quality: heldQuality({ plans: false }) };

// Rules 213 and 214 of docs/stages/06-quality/design.md, against the second calculation. The seeds were chosen for the drafts of *Rework* that are posted and reversed in them: 7, 9 and 7
// posted, 8, 9 and 6 reversals tried. Nothing is made in these stories: pieces have stories of their own in test/quality/workshop.
tellMakingStories('Random holds, reworks and issues of materials agree with the second calculation', { ...REWORK, acts: { ...inspectionActs, ...holdActs }, seeds: [60, 136, 82], length: 160 });

// Here the held goods were bought, so *Return to Supplier* and *Rework* share a hold, and sales orders and materials wait for the same goods.
tellMakingStories('Random reworks between sales, purchases and returns agree with the second calculation', {
  ...REWORK, trade: trade(), acts: { ...ordering, ...inspectionActs, ...holdActs }, seeds: [45, 89], length: 250,
});
