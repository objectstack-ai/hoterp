import { P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';

export const Warehouse = ObjectSchema.create({
  name: 'erp_warehouse',
  label: 'Warehouse',
  pluralLabel: 'Warehouses',
  description: 'A place where stock is kept and counted by itself.',
  icon: 'warehouse',
  color: 'teal',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['code', 'name', 'keeper', 'active'],
  searchableFields: ['code', 'name'],
  relatedLists: [
    { list: 'erp_stock_balance', columns: ['item', 'item_code', 'batch', 'shelf', 'on_hand', 'waiting', 'held', 'expires_on'] },
    { list: 'erp_stock_ledger', columns: ['source_document_number', 'ledger_date', 'quantity', 'item', 'item_code', 'batch', 'shelf', 'reason'] },
    { list: 'erp_shelf', columns: ['code', 'path', 'name', 'walk_number', 'active'] },
    'erp_reorder_level',
    'erp_reserved_beyond_notice',
  ],
  fieldGroups: [
    { key: 'warehouse', label: 'Warehouse', fields: ['code', 'name', 'keeper', 'active', 'has_shelves', 'address'] },
    { key: 'planning', label: 'Planning', fields: ['planned', 'planned_with'] },
  ],
  fields: {
    code: { type: 'text', label: 'Code', required: true, unique: 'organization', maxLength: 50 },
    name: { type: 'text', label: 'Name', required: true, maxLength: 200 },
    keeper: {
      type: 'user',
      label: 'Keeper',
      required: true,
      deleteBehavior: 'restrict',
      inlineHelpText: 'Is told when an item in this warehouse runs low.',
    },
    address: { type: 'address', label: 'Address' },
    active: {
      type: 'boolean',
      label: 'Active',
      defaultValue: true,
      inlineHelpText: 'An inactive warehouse takes part in nothing. One that holds stock stays active.',
    },
    // Written when a shelf is saved (src/logic/shelves/shelf-as-saved.ts): a view, a button and a print can ask no other object.
    has_shelves: { type: 'boolean', label: 'Has Shelves', readonly: true, defaultValue: false, inlineHelpText: 'While one of its shelves is active.' },
    // Rule 252 of docs/stages/05/design.md. What may be chosen: src/hooks/planning-places.hook.ts.
    planned: {
      type: 'select',
      label: 'Planned',
      defaultValue: 'with_main',
      options: [
        { value: 'with_main', label: 'Together with the Main One', color: 'blue' },
        { value: 'by_itself', label: 'By Itself', color: 'green' },
        { value: 'with_another', label: 'Together with Another One', color: 'purple' },
        { value: 'not_at_all', label: 'Not at All', color: 'gray' },
      ],
      inlineHelpText: 'Warehouses that are planned together count as one place. Not at all: what it holds, needs or expects is left out, as for returned or damaged goods.',
    },
    planned_with: {
      type: 'lookup',
      label: 'Planned Together With',
      reference: 'erp_warehouse',
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      relatedList: false,
      lookupFilters: [{ field: 'planned', operator: 'eq', value: 'by_itself' }],
      visibleWhen: P`has(record.planned) && record.planned == 'with_another'`,
      requiredWhen: P`has(record.planned) && record.planned == 'with_another'`,
      inlineHelpText: 'A warehouse that is planned by itself.',
    },
  },
  indexes: [{ fields: ['planned_with'] }],
});
