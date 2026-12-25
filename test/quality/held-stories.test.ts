import { tellStories } from '../movements/storyteller';
import { reverse } from '../reverse/reversing';
import { heldQuality, holdActs } from './held-story-acts';
import { inspectionActs } from './story-acts';

const HELD = {
  kinds: { closing: false, reversal: true },
  acts: { reverse, ...inspectionActs, ...holdActs },
  quality: heldQuality({ 'blocked batches': false }),
  length: 250,
};

tellStories('Random holds, decisions and reversals between random movements and inspections agree with the second calculation', { ...HELD, seeds: [1, 5] });

// The batches are blocked and unblocked between the steps (rule 215).
tellStories('Random holds, decisions and reversals while batches are blocked and unblocked agree with the second calculation', { ...HELD, blocking: true, seeds: [2] });
