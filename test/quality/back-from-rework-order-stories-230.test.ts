import { tellBackFromReworkOrderStories } from './rework-stories';

// Chosen as those of ./back-from-rework-stories.test.ts: 5 returns to a hold are posted, 3 reversed and 8 postings and reversals refused by rule 214.
tellBackFromReworkOrderStories(230);
