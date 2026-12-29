import { costs } from '../costs/story-acts';
import { tellStories } from '../movements/storyteller';
import { ringStory } from '../oracle/story';
import { orderActs, trade } from '../orders/storyteller';
import { reverse } from '../reverse/reversing';
import { conversionCosts, convertingActs, withConversions } from './story-acts';

tellStories('Items that are converted into each other on one day agree with the second calculation', {
  told: ringStory,
  acts: { reverse, ...orderActs, ...convertingActs },
  trade: withConversions(trade()),
  costs: conversionCosts(costs()),
  seeds: [1, 2, 3, 4, 5, 6],
});
