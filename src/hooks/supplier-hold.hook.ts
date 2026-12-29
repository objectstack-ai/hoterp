import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { holdChanged } from '../logic/money/supplier-hold.js';

/** Rule 95a of docs/stages/03/design.md: `holdChanged`. */
export const KeepMomentOfHold = defineHook({
  name: 'erp_supplier_hold',
  label: 'A hold on payments keeps the moment it was set, and its reason goes with it',
  object: 'erp_supplier',
  events: ['beforeInsert', 'beforeUpdate'],
  condition: P`record.payments_on_hold == true ? (previous == null || previous.payments_on_hold != true) : record.payments_held_because != null`,
  handler: holdChanged,
  capabilities: [],
  timeoutMs: 5_000,
});
