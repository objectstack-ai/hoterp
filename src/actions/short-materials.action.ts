import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

/**
 * Card 8: what is still needed, what is there for it and what is short (*Words used here*), worked out when the button is pressed and shown as a table
 * (`resultDialog`). On a work order it lists the materials of that order, and *Short Materials* in the menu those of all released orders, by item and warehouse.
 */
export const CheckMaterials = defineAction({
  name: 'erp_check_materials',
  label: 'Check Materials',
  objectName: 'erp_work_order',
  icon: 'list-checks',
  type: 'script',
  order: 8,
  locations: ['record'],
  requiredPermissions: ['erp_see_short_materials'],
  visible: P`record.status in ['draft', 'released']`,
  description: 'Shows for each material what is still needed, what is there for it and what is short.',
  // Card 8 adds the table. Without its own word the button would say "I have saved this".
  resultDialog: { title: 'Materials', acknowledge: 'Close' },
  ...notBuiltYet(['erp_see_short_materials']),
});

export const ShortMaterials = defineAction({
  name: 'erp_short_materials',
  label: 'Short Materials',
  objectName: 'erp_work_order',
  icon: 'triangle-alert',
  type: 'script',
  locations: ['list'],
  requiredPermissions: ['erp_see_short_materials'],
  description: 'Shows which materials are short over all released work orders, by item and warehouse.',
  // Card 8 adds the table. Without its own word the button would say "I have saved this".
  resultDialog: { title: 'Short Materials', acknowledge: 'Close' },
  ...notBuiltYet(['erp_see_short_materials'], 'no record'),
});
