import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { deliverySaved } from '../logic/goods/deliveries-as-saved.js';
import { refusals } from '../posting/refusals.js';

/** Rule 8 for the delivery itself: a change saved while someone posts it is either posted or refused, and so is its deletion. Card 6 owns this file. */
export const KeepDeliveryWithDraft = defineHook({
  name: 'erp_delivery_of_draft',
  label: 'A delivery changes only while it is a draft',
  object: 'erp_delivery',
  events: ['beforeUpdate', 'beforeDelete'],
  condition: P`record.corrected_by == previous.corrected_by`,
  refusals: refusals('JUST_POSTED'),
  runAs: 'system', // the status is read-only for a person
  handler: deliverySaved,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 5_000,
});
