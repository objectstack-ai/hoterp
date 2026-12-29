import { tellStories } from '../movements/storyteller';
import { reverse } from '../reverse/reversing';
import { countingActs } from '../counts/acts';
import { correctActs, corrections, expectMet } from './story-acts';

tellStories('Random movements that are corrected come out as the second calculation has them', {
  kinds: { count: true, reversal: true },
  acts: { ...countingActs, reverse, ...correctActs },
  corrections,
  seeds: [52], // 17 corrections, among them some of corrections
});
expectMet('erp_stock_movement', 'a movement put right', 'a correction deleted', 'a line saved anew');
