import { F, P, cel } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { ISSUE_REASONS, OTHER_REASON, RECEIPT_REASONS } from './stock-reasons.js';

/**
 * Goods that come in, go out or change warehouse. The status is written by the actions only, and `closedStates` closes a
 * posted or reversed movement together with its lines.
 */
export const StockMovement = ObjectSchema.create({
  name: 'erp_stock_movement',
  label: 'Stock Movement',
  pluralLabel: 'Stock Movements',
  description: 'A receipt, an issue or a transfer of stock.',
  icon: 'arrow-left-right',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'movement_number',
  stageField: false,
  closedStates: { status: ['posted', 'reversed'] },
  highlightFields: ['movement_number', 'movement_type', 'reason', 'movement_date', 'status'],
  searchableFields: ['movement_number', 'party_document_number', 'note'],
  enable: { files: true, clone: false }, // our own Copy brings the lines along,
  fieldGroups: [
    {
      key: 'movement',
      label: 'Movement',
      // The last one is hidden. Lint does not see that Post reads it, and takes a field that nothing uses for a mistake.
      fields: [
        'movement_number', 'status', 'movement_type', 'reason', 'movement_date', 'from_warehouse', 'to_warehouse', 'reverses', 'may_correct_stock',
      ],
    },
    { key: 'lines', label: 'Lines', relatedList: 'erp_stock_movement_line' },
    { key: 'party', label: 'Supplier or Customer', fields: ['supplier', 'customer', 'party_document_number', 'note'] },
  ],
  fields: {
    movement_number: { type: 'autonumber', label: 'Number', autonumberFormat: 'SM-{00000}' },
    status: {
      type: 'select',
      label: 'Status',
      readonly: true,
      defaultValue: 'draft',
      options: [
        { value: 'draft', label: 'Draft', color: 'gray' },
        { value: 'posted', label: 'Posted', color: 'green' },
        { value: 'reversed', label: 'Reversed', color: 'orange' },
      ],
    },
    movement_type: {
      type: 'select',
      label: 'Type',
      required: true,
      options: [
        { value: 'receipt', label: 'Receipt', color: 'green' },
        { value: 'issue', label: 'Issue', color: 'blue' },
        { value: 'transfer', label: 'Transfer', color: 'purple' },
      ],
    },
    reason: {
      type: 'select',
      label: 'Reason',
      dependsOn: ['movement_type'],
      visibleWhen: P`has(record.movement_type) && record.movement_type in ['receipt', 'issue']`,
      requiredWhen: P`has(record.movement_type) && record.movement_type in ['receipt', 'issue']`,
      inlineHelpText: 'Opening stock, found and scrap correct what the system holds, so only a manager posts them.',
      options: [
        ...RECEIPT_REASONS.map((reason) => ({
          ...reason,
          visibleWhen: P`has(record.movement_type) && record.movement_type == 'receipt'`,
        })),
        ...ISSUE_REASONS.map((reason) => ({
          ...reason,
          visibleWhen: P`has(record.movement_type) && record.movement_type == 'issue'`,
        })),
        { ...OTHER_REASON, visibleWhen: P`has(record.movement_type) && record.movement_type in ['receipt', 'issue']` },
      ],
    },
    movement_date: {
      type: 'date',
      label: 'Date',
      required: true,
      defaultValue: cel`today()`,
      inlineHelpText: 'The day the goods moved. It may be earlier than today, not later.',
    },
    from_warehouse: {
      type: 'lookup',
      label: 'From Warehouse',
      reference: 'erp_warehouse',
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      visibleWhen: P`has(record.movement_type) && record.movement_type in ['issue', 'transfer']`,
      requiredWhen: P`has(record.movement_type) && record.movement_type in ['issue', 'transfer']`,
    },
    to_warehouse: {
      type: 'lookup',
      label: 'To Warehouse',
      reference: 'erp_warehouse',
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      visibleWhen: P`has(record.movement_type) && record.movement_type in ['receipt', 'transfer']`,
      requiredWhen: P`has(record.movement_type) && record.movement_type in ['receipt', 'transfer']`,
    },
    supplier: {
      type: 'lookup',
      label: 'Supplier',
      reference: 'erp_supplier',
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      visibleWhen: P`has(record.movement_type) && record.movement_type in ['receipt', 'issue']`,
    },
    customer: {
      type: 'lookup',
      label: 'Customer',
      reference: 'erp_customer',
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      visibleWhen: P`has(record.movement_type) && record.movement_type in ['receipt', 'issue']`,
    },
    party_document_number: {
      type: 'text',
      label: 'Their Document Number',
      maxLength: 100,
      inlineHelpText: "The number on the supplier's delivery note or the customer's order.",
      visibleWhen: P`has(record.movement_type) && record.movement_type in ['receipt', 'issue']`,
    },
    note: { type: 'textarea', label: 'Note', maxLength: 2000 },
    // For the bodies that post. A body is not told what day it is where the company is, but a formula knows.
    today: { type: 'formula', label: 'Today', returnType: 'date', expression: F`today()`, hidden: true },
    // Nor is it told what its caller may do. The platform leaves this field out of what someone without the capability reads:
    // `callerMay` in src/posting/posting.ts.
    may_correct_stock: {
      type: 'formula',
      label: 'May Correct Stock',
      returnType: 'boolean',
      expression: F`true`,
      requiredPermissions: ['erp_post_correction'],
      hidden: true,
    },
    reverses: {
      type: 'lookup',
      label: 'Reverses',
      reference: 'erp_stock_movement',
      readonly: true,
      deleteBehavior: 'restrict',
      relatedListTitle: 'Reversed By',
      visibleWhen: P`has(record.reverses) && record.reverses != null`,
    },
  },
  // The options of `reason` are checked when it is written, not when only the type changes.
  validations: [
    ...[
      { type: 'receipt', reasons: [...RECEIPT_REASONS, OTHER_REASON] },
      { type: 'issue', reasons: [...ISSUE_REASONS, OTHER_REASON] },
    ].map(({ type, reasons }) => ({
      name: `erp_reason_of_${type}`,
      type: 'script' as const,
      condition: `record.movement_type == '${type}' && record.reason != null && !(record.reason in [${reasons.map(({ value }) => `'${value}'`).join(', ')}])`,
      message: `This is not a reason for ${type === 'issue' ? 'an issue' : 'a receipt'}. Choose another one.`,
    })),
  ],
  indexes: [{ fields: ['status', 'movement_date'] }],
});
