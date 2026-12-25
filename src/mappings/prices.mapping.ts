import { defineMapping } from '@objectstack/spec/data';
import { UNIT_CODES } from './units.js';

// What an order line costs and where it goes, from a spreadsheet. Each has the columns of a template in the manual (src/docs/erp_sales_prices.md,
// erp_purchasing_prices.md and erp_sales_orders.md): keep the two the same. A row whose key is there already changes that record.

export const same = (...columns: [source: string, target: string][]) => columns.map(([source, target]) => ({ source, target }));
export const unit = { source: 'Unit', target: 'unit', transform: 'map' as const, params: { valueMap: UNIT_CODES } };

export const SalesPriceMapping = defineMapping({
  name: 'erp_sales_price_spreadsheet',
  label: 'Sales prices from a spreadsheet',
  targetObject: 'erp_sales_price',
  mode: 'upsert',
  upsertKey: ['item', 'unit', 'currency', 'customer', 'valid_from'],
  fieldMapping: [...same(['Item', 'item']), unit, ...same(['Currency', 'currency'], ['Customer', 'customer'], ['Valid From', 'valid_from'], ['Price', 'price'])],
});

export const SupplierItemMapping = defineMapping({
  name: 'erp_supplier_item_spreadsheet',
  label: 'Supplier items from a spreadsheet',
  targetObject: 'erp_supplier_item',
  mode: 'upsert',
  upsertKey: ['item', 'supplier'],
  fieldMapping: [...same(['Item', 'item'], ['Supplier', 'supplier'], ['Their Code', 'supplier_code']), unit, ...same(['Currency', 'currency'], ['Price Today', 'price'])],
});

export const CustomerAddressMapping = defineMapping({
  name: 'erp_customer_address_spreadsheet',
  label: 'Customer addresses from a spreadsheet',
  targetObject: 'erp_customer_address',
  mode: 'upsert',
  upsertKey: ['customer', 'name'],
  fieldMapping: same(
    ['Customer', 'customer'], ['Name', 'name'], ['Contact Person', 'contact_person'], ['Phone', 'phone'], ['Active', 'active'],
    ['Street', 'address.street'], ['City', 'address.city'], ['State', 'address.state'], ['Postal Code', 'address.postalCode'], ['Country', 'address.countryCode'],
  ),
});
