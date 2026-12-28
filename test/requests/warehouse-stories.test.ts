import { tellRequestStory } from './storyteller';

// *Order* with a warehouse for the lines without one. The seed was chosen because lines get it, one of them after its order was cancelled, others are left alone because a draft or a
// confirmed order names them, and an inactive warehouse is refused.
tellRequestStory(18, { warehouseForLines: true });
