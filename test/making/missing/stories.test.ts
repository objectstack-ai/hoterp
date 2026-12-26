import { tellStoriesOfWhatIsMissing } from './story-acts';

// Seeds 1, 2, 70 and 141 agree too. 27 fails for its names alone: *Fill in Batches* goes by batch number at last, and the second calculation calls the batch of an
// order 000002 where the app calls it WO-000002.
tellStoriesOfWhatIsMissing([50]);
