import { defineMapping } from '@objectstack/spec/data';
import { UNIT_CODES } from './units.js';

// Each has the columns of a template in the manual (src/docs/erp_setup_import.md). Keep the two the same. A row whose key is there already
// changes that record, so a corrected spreadsheet can be imported again.

export const same = (...columns: [source: string, target: string][]) => columns.map(([source, target]) => ({ source, target }));
export const unit = (source: string, target: string) => ({ source, target, transform: 'map' as const, params: { valueMap: UNIT_CODES } });
const address = (prefix: string, field: string) =>
  same(
    [`${prefix}Street`, `${field}.street`],
    [`${prefix}City`, `${field}.city`],
    [`${prefix}State`, `${field}.state`],
    [`${prefix}Postal Code`, `${field}.postalCode`],
    [`${prefix}Country`, `${field}.countryCode`],
  );

export const ItemMapping = defineMapping({
  name: 'erp_item_spreadsheet',
  label: 'Items from a spreadsheet',
  targetObject: 'erp_item',
  mode: 'upsert',
  upsertKey: ['code'],
  fieldMapping: [
    ...same(['Code', 'code'], ['Name', 'name'], ['Group', 'item_group']),
    unit('Base Unit', 'base_unit'),
    ...same(['Decimals', 'decimals'], ['Kept in Batches', 'batch_tracked'], ['Barcode', 'barcode'], ['Description', 'description'], ['Active', 'active']),
    ...same(
      ['Kind', 'kind'], ['Preferred Supplier', 'preferred_supplier'], ['May Exceed the Order By', 'may_exceed_percent'],
      ['May Be Delivered Above the Order By', 'may_be_delivered_above_percent'], ['Tax Rate', 'tax_rate'],
    ),
  ],
});

export const ItemUnitMapping = defineMapping({
  name: 'erp_item_unit_spreadsheet',
  label: 'Other units of items from a spreadsheet',
  targetObject: 'erp_item_unit',
  mode: 'upsert',
  upsertKey: ['item', 'unit'],
  fieldMapping: [...same(['Item', 'item']), unit('Unit', 'unit'), ...same(['Holds (Base Units)', 'base_units_per_unit'], ['Barcode', 'barcode'])],
});

export const WarehouseMapping = defineMapping({
  name: 'erp_warehouse_spreadsheet',
  label: 'Warehouses from a spreadsheet',
  targetObject: 'erp_warehouse',
  mode: 'upsert',
  upsertKey: ['code'],
  fieldMapping: [...same(['Code', 'code'], ['Name', 'name'], ['Keeper', 'keeper'], ['Active', 'active']), ...address('', 'address')],
});

/** The shelf it stands in is named by warehouse and code: two warehouses may use one code. */
export const ShelfMapping = defineMapping({
  name: 'erp_shelf_spreadsheet',
  label: 'Shelves from a spreadsheet',
  targetObject: 'erp_shelf',
  mode: 'upsert',
  upsertKey: ['warehouse', 'code'],
  fieldMapping: same(['Warehouse', 'warehouse'], ['Code', 'code'], ['Name', 'name'], ['Stands In', 'stands_in'], ['Walk Number', 'walk_number'], ['Active', 'active']),
});

const partner = [
  ...same(
    ['Code', 'code'], ['Name', 'name'], ['Tax Number', 'tax_number'], ['Tax Rate', 'tax_rate'], ['Payment Terms', 'payment_terms'], ['Currency', 'currency'], ['Active', 'active'],
    ['Contact Person', 'contact_person'], ['Phone', 'phone'], ['Email', 'email'],
  ),
  ...address('Billing ', 'billing_address'),
  ...address('Delivery ', 'delivery_address'),
];

export const CustomerMapping = defineMapping({
  name: 'erp_customer_spreadsheet',
  label: 'Customers from a spreadsheet',
  targetObject: 'erp_customer',
  mode: 'upsert',
  upsertKey: ['code'],
  fieldMapping: partner,
});

export const SupplierMapping = defineMapping({
  name: 'erp_supplier_spreadsheet',
  label: 'Suppliers from a spreadsheet',
  targetObject: 'erp_supplier',
  mode: 'upsert',
  upsertKey: ['code'],
  fieldMapping: partner,
});

/** Lines have no key of their own: importing a file twice adds them twice. */
export const MovementLineMapping = defineMapping({
  name: 'erp_stock_movement_line_spreadsheet',
  label: 'Movement lines from a spreadsheet',
  targetObject: 'erp_stock_movement_line',
  mode: 'insert',
  fieldMapping: [
    ...same(['Movement', 'stock_movement'], ['Item', 'item'], ['Barcode', 'scanned_barcode'], ['Batch', 'batch'], ['Quantity', 'quantity']),
    unit('Unit', 'unit'),
    ...same(['Unit Cost', 'unit_cost'], ['Shelf', 'shelf'], ['To Shelf', 'to_shelf']),
  ],
});
