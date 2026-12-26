import { tellMakingStories } from '../../making/issues/storyteller';
import type { Model } from '../../oracle/model';
import { inspectionActs, quality } from '../story-acts';

/** The reversal of a report whose pieces are inspected is the card of the reversal. */
const reversesInspected = (step: { do: string; document?: string }, model: Model) =>
  step.do === 'reverse made' && model.quality.inspections().some((id) => model.quality.inspection(id).source?.document === step.document);

// The seeds were chosen for how many reports of inspected operations there are, first and last ones.
tellMakingStories('Random reports and inspections of what they made agree with the second calculation', {
  kinds: { closing: false },
  making: ['reports', 'report anyway'],
  acts: inspectionActs,
  quality: quality({ holds: false, decisions: false, 'blocked batches': false }),
  leaveOut: reversesInspected as never,
  seeds: [94, 293],
  length: 200,
});
