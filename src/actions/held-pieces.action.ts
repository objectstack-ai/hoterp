import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { reworkHeld } from '../logic/quality/rework.js';
import { takeBack } from '../logic/quality/workshop/take-back.js';
import { SCRAPPED_LATER_REFUSALS } from '../outside/receiving.js';
import { POSTING_REFUSALS } from '../posting/posting.js';
import { refusals } from '../posting/refusals.js';
import { WORK_ORDER_REFUSALS } from '../production/work-orders.js';
import { DECIDE_REFUSALS } from './held-goods.action.js';

/**
 * Two buttons of part 6Q-2: rules 213 and 214 of docs/stages/06-quality/design.md. ⛔ None is for an AI agent, as no decision is.
 */

/** Goods in stock only: pieces are repaired at their operation. */
export const HeldGoodsRework = defineAction({
  name: 'erp_held_goods_rework',
  label: 'Rework',
  objectName: 'erp_hold',
  icon: 'wrench',
  type: 'script',
  order: 6,
  locations: ['record'],
  requiredPermissions: ['erp_decide_on_held_goods'],
  visible: P`record.status == 'open' && record.kind == 'goods'`,
  description: 'Makes a draft issue of these goods as a material of a released work order. They are held until it is posted.',
  submitText: 'Decide',
  params: [
    { name: 'quantity', label: 'Quantity', type: 'number', helpText: 'In the base unit. Leave empty for all that is left and not on a draft yet.' },
    // Offers released orders only, as on an issue.
    { field: 'work_order', objectOverride: 'erp_material_issue', required: true, helpText: 'A released one, which makes the goods again or repairs them.' },
    { field: 'note', objectOverride: 'erp_hold_decision', label: 'Note' },
  ],
  successMessage: '{{ result.issue_number }} is a draft.',
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_material_issue/record/${result.id}' },
  refusals: refusals(...DECIDE_REFUSALS, 'WORK_ORDER_NOT_RELEASED', 'DECISION_NOT_FOR_PIECES'),
  handler: reworkHeld,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

/** Goods that were scrapped come back with the reversal of their issue, so this is for pieces at an operation. */
export const HeldGoodsTakeBack = defineAction({
  name: 'erp_held_goods_take_back',
  label: 'Take Back',
  objectName: 'erp_hold_decision',
  icon: 'undo-2',
  type: 'script',
  order: 1,
  locations: ['record'],
  requiredPermissions: ['erp_decide_on_held_goods'],
  visible: P`record.decision == 'scrap' && record.document_record == null && record.taken_back != true`,
  confirmText: 'Take this decision back? The pieces are held again, and are good ones of their operation.',
  successMessage: 'The pieces are held again.',
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'DOCUMENT_BUSY', 'DECISION_STAYS', 'HOLD_CLOSED', 'MORE_THAN_WANTED', ...WORK_ORDER_REFUSALS, ...SCRAPPED_LATER_REFUSALS, ...POSTING_REFUSALS),
  handlerReads: {
    ledger_row: 'Written and never answered.',
  },
  handler: takeBack,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
