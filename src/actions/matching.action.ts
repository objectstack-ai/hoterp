import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { paymentButtons } from '../old357/money/payments.js';
import { WRITE_OFF_REASONS } from '../objects/money.js';
import { TICKED_ROWS } from './ticked.js';

/** Match, Write Off and Undo on what is open, on both sides: rules 64 to 66 of docs/stages/03/design.md. What the buttons do is in src/money/payments.ts. */
const receivable = paymentButtons('sales');
const payable = paymentButtons('purchase');
const onOpenItems = {
  type: 'script' as const,
  ...TICKED_ROWS,
  requiredPermissions: ['erp_enter_money'],
  visible: P`record.open_amount != 0`,
  refreshAfter: true,
};
const match = (whose: string) => ({
  ...onOpenItems,
  label: 'Match',
  icon: 'link',
  description: `Sets the ticked bills against the ticked credits and payments of the same ${whose} and currency, the oldest due date first.`,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description: `Sets open bills of one ${whose} against open credits and payments in the same currency, the oldest due date first, until one side is used up. Undo takes it back.`,
  },
});
const writeOff = {
  ...onOpenItems,
  label: 'Write Off',
  icon: 'eraser',
  description: 'What is still open on the ticked ones is written off today, or a part of it when one is ticked.',
  submitText: 'Write Off',
  params: [{
    name: 'reason', label: 'Why', type: 'select' as const, required: true, options: WRITE_OFF_REASONS,
    helpText: 'Small Difference and Will Not Be Paid are for the accounts manager.',
  }, {
    name: 'amount', label: 'Amount', type: 'number' as const,
    helpText: 'Leave it empty for all that is open. Type an amount only when one is ticked, above zero also for what we owe.',
  }],
};
const undo = {
  label: 'Undo',
  icon: 'undo-2',
  type: 'script' as const,
  locations: ['record' as const, 'record_row' as const],
  requiredPermissions: ['erp_enter_money'],
  visible: P`record.kind in ['matched', 'written_off'] && record.reverses == null`,
  confirmText: 'Undo it? What was matched or written off is open again from today.',
  refreshAfter: true,
};

export const MatchReceivables = defineAction({ ...match('customer'), ...receivable.match, name: 'erp_match_receivables', objectName: 'erp_receivable' });
export const MatchPayables = defineAction({ ...match('supplier'), ...payable.match, name: 'erp_match_payables', objectName: 'erp_payable' });
export const WriteOffReceivables = defineAction({ ...writeOff, ...receivable.writeOff, name: 'erp_write_off_receivables', objectName: 'erp_receivable' });
export const WriteOffPayables = defineAction({ ...writeOff, ...payable.writeOff, name: 'erp_write_off_payables', objectName: 'erp_payable' });
export const UndoReceivableEntry = defineAction({ ...undo, ...receivable.undo, name: 'erp_undo_receivable_entry', objectName: 'erp_receivable_entry' });
export const UndoPayableEntry = defineAction({ ...undo, ...payable.undo, name: 'erp_undo_payable_entry', objectName: 'erp_payable_entry' });
