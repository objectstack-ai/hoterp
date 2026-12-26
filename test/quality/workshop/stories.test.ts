import { tellMakingStories } from '../../making/issues/storyteller';
import { heldQuality, holdActs } from '../held-story-acts';
import { inspectionActs, quality } from '../story-acts';

const ABOUT = {
  kinds: { closing: false }, making: ['reports', 'report anyway'] as ('reports' | 'report anyway')[], length: 200,
};
/** The story's own holds and decisions are about goods in stock: test/quality/held-stories.test.ts. */
const PIECES = { holds: false, decisions: false, 'blocked batches': false };

// The seeds were chosen for how many reports of inspected operations there are, first and last ones.
tellMakingStories('Random reports and inspections of what they made agree with the second calculation', {
  ...ABOUT, acts: inspectionActs, quality: quality(PIECES), seeds: [94, 293],
});

// The seeds were chosen for reversals that are accepted, some of them after several inspections of the same pieces.
tellMakingStories('Random decisions about the pieces that are held, and reversals of their reports, agree with the second calculation', {
  ...ABOUT, acts: { ...inspectionActs, ...holdActs }, quality: heldQuality(PIECES), decisions: true, seeds: [13, 24, 293],
});
