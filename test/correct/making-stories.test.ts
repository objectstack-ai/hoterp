import { tellMakingStories } from '../making/issues/storyteller';
import { correctActs, corrections, expectMet } from './story-acts';

tellMakingStories('Random issues and returns that are corrected agree with the second calculation', {
  making: ['issues', 'material returns'],
  acts: correctActs,
  corrections,
  seeds: [31], // six issues and returns
  length: 200,
});
expectMet('erp_material_issue', 'erp_stock_movement');
