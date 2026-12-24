import { F, P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { storedItemCode } from './stored-item-code.js';

/** What a supplier calls an item and asks for it today. Earlier prices are in the audit log. */
export const SupplierItem = ObjectSchema.create({
  name: 'erp_supplier_item',
  label: 'Supplier Item',
  pluralLabel: 'Supplier Items',
  description: 'What a supplier calls an item, and what it costs there today.',
  icon: 'package-search',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['item', 'supplier', 'supplier_code', 'unit', 'price', 'currency'],
  searchableFields: ['supplier_code'],
  fields: {
    name: { type: 'formula', label: 'Name', returnType: 'text', expression: F`record.item.name + ' · ' + record.supplier.name` },
    item: {
      type: 'lookup',
      label: 'Item',
      reference: 'erp_item',
      required: true,
      deleteBehavior: 'cascade',
      descriptionField: 'code',
      lookupAutofill: [{ target: 'unit', source: 'base_unit', overwrite: true }],
      relatedListTitle: 'Suppliers',
      relatedListColumns: ['supplier', 'supplier_code', 'unit', 'price', 'currency'],
    },
    item_code: storedItemCode,
    supplier: {
      type: 'lookup',
      label: 'Supplier',
      reference: 'erp_supplier',
      required: true,
      deleteBehavior: 'cascade',
      descriptionField: 'code',
      lookupAutofill: [{ target: 'currency', source: 'currency', overwrite: false }],
      relatedListTitle: 'Items',
      relatedListColumns: ['item', 'supplier_code', 'unit', 'price', 'currency'],
    },
    supplier_code: { type: 'text', label: 'Their Code', maxLength: 100, inlineHelpText: 'What the supplier calls the item. Printed on the purchase order.' },
    unit: { type: 'text', label: 'Unit', required: true, unitConfig: { unitMode: 'code' }, inlineHelpText: 'The unit the price is for.' },
    currency: {
      type: 'text',
      label: 'Currency',
      valueDomain: 'iso_4217_currency',
      requiredWhen: P`has(record.price) && record.price != null`, // rule 28 takes only a price in the order's currency
      inlineHelpText: 'The three-letter code, such as USD. A price needs one.',
    },
    price: {
      type: 'number',
      label: 'Price Today',
      precision: 15,
      scale: 5,
      min: 0,
      requiredPermissions: ['erp_see_costs'],
      inlineHelpText: 'For one of the unit, without tax. New lines of purchase orders start with it.',
    },
    // Rule 202. The quality manager sets it.
    received_without_inspection: {
      type: 'boolean',
      label: 'Received Without Inspection',
      defaultValue: false,
      inlineHelpText: 'This supplier is trusted with this item: what comes from them is not inspected, also when the item has a plan.',
    },
  },
  indexes: [{ fields: ['item', 'supplier'], unique: 'organization' }, { fields: ['item_code'] }],
});
