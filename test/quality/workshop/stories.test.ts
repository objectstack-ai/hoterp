import { tellMakingStories } from '../../making/issues/storyteller';
import type { Model } from '../../oracle/model';
import { heldQuality, holdActs } from '../held-story-acts';
import { inspectionActs, quality } from '../story-acts';

/** The reversal of a report whose pieces are inspected is the card of the reversal. */
const reversesInspected = (step: { do: string; document?: string }, model: Model) =>
  step.do === 'reverse made' && model.quality.inspections().some((id) => model.quality.inspection(id).source?.document === step.document);
const ABOUT = {
  kinds: { closing: false }, making: ['reports', 'report anyway'] as ('reports' | 'report anyway')[], leaveOut: reversesInspected as never, length: 200,
};
/** The story's own holds and decisions are about goods in stock: test/quality/held-stories.test.ts. */
const PIECES = { holds: false, decisions: false, 'blocked batches': false };

// The seeds were chosen for how many reports of inspected operations there are, first and last ones.
tellMakingStories('Random reports and inspections of what they made agree with the second calculation', {
  ...ABOUT, acts: inspectionActs, quality: quality(PIECES), seeds: [94, 293],
});

tellMakingStories('Random decisions about the pieces that are held, and what is taken back, agree with the second calculation', {
  ...ABOUT, acts: { ...inspectionActs, ...holdActs }, quality: heldQuality(PIECES), decisions: true, seeds: [94, 293],
});
