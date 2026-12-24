import { tellStories } from '../movements/storyteller';
import { reverse } from '../reverse/reversing';
import { countingActs } from './acts';

tellStories('Random counts between random movements and reversals agree with the second calculation', {
  kinds: { count: true, reversal: true },
  acts: { reverse, ...countingActs },
});
