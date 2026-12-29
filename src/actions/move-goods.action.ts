import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { moveHold, moveInspection } from '../logic/shelves/move.js';
import { POSTING_REFUSALS } from '../posting/posting.js';
import { refusals, type RefusalCode } from '../posting/refusals.js';
import { PRESSED_REFUSALS } from '../quality/inspections.js';

const MOVE_REFUSALS = [...PRESSED_REFUSALS, ...POSTING_REFUSALS, 'INSPECTION_CLOSED', 'HOLD_CLOSED'] satisfies RefusalCode[];

const forAgents = (what: string) => ({
  exposed: true as const,
  requiresConfirmation: true,
  description: `${what} is put on another shelf of its warehouse at once, and stays as it was: it still waits, or is still held. \`shelf\` is the id of a shelf of that warehouse without others in it. Without it the goods are taken off their shelf. Goods that anybody may use are moved with a transfer instead.`,
});

/** Rule 389 of docs/stages/07/design.md: what waits or is held is put on another shelf of its warehouse, or off its shelf. A transfer does not take it. */
const move = {
  label: 'Move',
  icon: 'move',
  type: 'script' as const,
  order: 7,
  locations: ['record' as const],
  requiredPermissions: ['erp_move_goods'],
  submitText: 'Move',
  params: [{
    name: 'shelf', label: 'Shelf', type: 'lookup' as const, reference: 'erp_shelf', helpText: 'Where they are put. Leave empty to take them off their shelf.',
    lookupFilters: [{ field: 'warehouse', operator: 'eq' as const, value: { $record: 'warehouse' } }, { field: 'active', operator: 'eq' as const, value: true }],
  }],
  successMessage: 'The goods are on {{ result.shelf }} now.',
  outcomeMessages: { off: 'The goods are on no shelf now.' },
  refreshAfter: true,
  capabilities: ['api.read' as const, 'api.write' as const, 'api.transaction' as const],
  timeoutMs: 30_000,
};

export const MoveInspectedGoods = defineAction({
  ...move,
  name: 'erp_move_inspected_goods',
  objectName: 'erp_inspection',
  ai: forAgents('All that waits on this inspection'),
  description: 'All that waits on this inspection is put on another shelf of the warehouse, and goes on waiting. Split the inspection first to move a part.',
  visible: P`record.status in ['open', 'in_progress'] && record.kind != 'pieces'`,
  refusals: refusals(...MOVE_REFUSALS),
  handler: moveInspection,
});

export const MoveHeldGoods = defineAction({
  ...move,
  name: 'erp_move_held_goods',
  objectName: 'erp_hold',
  ai: forAgents('All that is left on this hold'),
  description: 'All that is left on this hold is put on another shelf of the warehouse, and stays held.',
  visible: P`record.status == 'open' && record.kind != 'pieces'`,
  refusals: refusals(...MOVE_REFUSALS),
  handler: moveHold,
});
