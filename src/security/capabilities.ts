import { defineCapability } from '@objectstack/spec';

// What a permission set may let someone do beyond reading and saving records. Actions and fields name these.
export const EnterStock = defineCapability({
  name: 'erp_enter_stock',
  label: 'Prepare stock documents',
  description: 'Copy a movement, fill in batches and load stock into a count.',
  scope: 'org',
});
export const PostMovement = defineCapability({
  name: 'erp_post_movement',
  label: 'Post stock movements',
  description: 'Post a movement, except with the reasons opening stock, found, scrap and other, and except an issue dated back of a batch that has expired since.',
  scope: 'org',
});
export const PostCorrection = defineCapability({
  name: 'erp_post_correction',
  label: 'Post stock corrections',
  description: 'Post a movement with the reason opening stock, found, scrap or other, and an issue dated back of a batch that has expired since.',
  scope: 'org',
});
export const ReverseMovement = defineCapability({
  name: 'erp_reverse_movement',
  label: 'Reverse stock movements',
  description: 'Reverse a posted movement.',
  scope: 'org',
});
export const PostCount = defineCapability({
  name: 'erp_post_count',
  label: 'Post stock counts',
  description: 'Post a count, work out its differences before that, and see what the system held and by how much the count differs.',
  scope: 'org',
});
export const SeeCosts = defineCapability({
  name: 'erp_see_costs',
  label: 'See and enter costs',
  description: 'See and enter the unit cost on receipt lines.',
  scope: 'org',
});
