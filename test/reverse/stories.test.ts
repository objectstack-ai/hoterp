import { tellStories } from '../movements/storyteller';
import { reverse } from './reversing';

tellStories('Random reversals come out as the second calculation has them', { kinds: { reversal: true }, acts: { reverse } });
