import { tellStories } from '../movements/storyteller';
import { reverse } from '../reverse/reversing';
import { heldQuality, holdActs } from './held-story-acts';
import { inspectionActs } from './story-acts';

// Card 5 tells of blocked batches.
tellStories('Random holds, decisions and reversals between random movements and inspections agree with the second calculation', {
  kinds: { closing: false, reversal: true },
  acts: { reverse, ...inspectionActs, ...holdActs },
  quality: heldQuality({ 'blocked batches': false }),
  seeds: [1, 5],
  length: 250,
});
