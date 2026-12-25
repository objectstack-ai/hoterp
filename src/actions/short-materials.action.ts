import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { checkMaterials, shortMaterials } from '../logic/production/short-materials.js';
import { POSTING_REFUSALS } from '../posting/posting.js';
import { refusals } from '../posting/refusals.js';

// A phone shows the first of them.
const columns = [
  { path: 'item', label: 'Material' },
  { path: 'needed', label: 'Still Needed' },
  { path: 'there', label: 'There for It' },
  { path: 'short', label: 'Short' },
  { path: 'waiting', label: 'Waiting' },
  { path: 'held', label: 'Held' },
  { path: 'warehouse', label: 'Warehouse' },
];
const shown = {
  objectName: 'erp_work_order',
  type: 'script' as const,
  requiredPermissions: ['erp_see_short_materials'],
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', ...POSTING_REFUSALS),
};

export const CheckMaterials = defineAction({
  ...shown,
  name: 'erp_check_materials',
  label: 'Check Materials',
  icon: 'list-checks',
  order: 8,
  locations: ['record'],
  visible: P`record.status in ['draft', 'released']`,
  description: 'Shows for each material what is still needed, what is there for it and what is short.',
  resultDialog: {
    title: 'Materials',
    description:
      'In the base unit of each material. What is reserved for other orders is not there for this one. Waiting is what waits for inspection in that warehouse, and Held what is not OK there: neither is there for the order yet. For an order that was never released, it is what the order would need.',
    acknowledge: 'Close',
    fields: [{ path: 'materials', format: 'table', columns }],
  },
  handler: checkMaterials,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

export const ShortMaterials = defineAction({
  ...shown,
  name: 'erp_short_materials',
  label: 'Short Materials',
  icon: 'triangle-alert',
  locations: ['list'],
  description: 'Shows which materials are short over all released work orders, by item and warehouse.',
  resultDialog: {
    title: 'Short Materials',
    description:
      'What all released work orders together still need beyond what is there, in the base unit of each material. Waiting is what waits for inspection in that warehouse, and Held what is not OK there. The work order that is due first comes first. When nothing is listed, there is enough for all of them.',
    acknowledge: 'Close',
    fields: [{ path: 'materials', format: 'table', columns: [...columns, { path: 'orders', label: 'Work Orders', format: 'code-list' }] }],
  },
  handler: shortMaterials,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
