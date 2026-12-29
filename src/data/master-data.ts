import { defineSeed, type Seed } from '@objectstack/spec/data';
import { Customer } from '../objects/customer.object.js';
import { ItemGroup } from '../objects/item-group.object.js';
import { ItemUnit } from '../objects/item-unit.object.js';
import { Item } from '../objects/item.object.js';
import { Supplier } from '../objects/supplier.object.js';
import { Warehouse } from '../objects/warehouse.object.js';
import { RATE, ratesAndTerms, TERMS } from './money/master-data.js';
import { inspectionPlans } from './quality/plans.js';

// The items, warehouses and partners of Maple Lane Furniture, a workshop with a shop. Everybody and everything here is made up. Units are
// codes of the platform's catalogue. Barcodes begin with 2, the range that is free for use inside a company.
// Only the development server loads it (`env: ['dev']`): a customer's company starts empty.
const env: Seed['env'] = ['dev'];

const PIECE = 'H87';
const PAIR = 'PR';
const METRE = 'MTR';
const LITRE = 'LTR';
const US_GALLON = 'GLL';
const KILOGRAM = 'KGM';
const BAG = 'XBG';
const BOTTLE = 'XBO';
const BOX = 'XBX';
const BUNDLE = 'XBE';
const CARTON = 'XCT';
const CASE = 'XCS';
const DRUM = 'XDR';
const PALLET = 'XPX';
const ROLL = 'XRO';

/** What goes into the big desk is planned by need (./planning/company.ts), and everything else by level. */
const boughtByNeed = (days_to_get_it: number, more: { in_multiples_of?: number } = {}) => ({ planned_by: 'need', get_it_by: 'buying', days_to_get_it, ...more }) as const;

const groups = defineSeed(ItemGroup, {
  env,
  externalId: 'name',
  records: Object.entries({
    Materials: ['Boards', 'Hardware', 'Oil and Glue', 'Packaging'],
    'Finished Goods': ['Desks and Tables', 'Chairs', 'Storage'],
  }).flatMap(([parent_group, names]) => [{ name: parent_group }, ...names.map((name) => ({ name, parent_group }))]),
});

const items = defineSeed(Item, {
  env,
  externalId: 'code',
  records: [
    { code: 'BRD-OAK-18', name: 'Oak Panel 18 mm', item_group: 'Boards', base_unit: PIECE, decimals: 0, preferred_supplier: 'S-1001', inspect_when_received: 'Panels, Surface and Thickness', description: '2440 × 1220 mm, both sides sanded.', ...boughtByNeed(10, { in_multiples_of: 40 }) },
    { code: 'BRD-BIR-12', name: 'Birch Plywood 12 mm', item_group: 'Boards', base_unit: PIECE, decimals: 0, preferred_supplier: 'S-1002', description: '2440 × 1220 mm. Backs and drawer bottoms.' },
    { code: 'BRD-MDF-18', name: 'White MDF Panel 18 mm', item_group: 'Boards', base_unit: PIECE, decimals: 0, preferred_supplier: 'S-1001', description: '2800 × 2070 mm.' },
    { code: 'EDG-OAK-22', name: 'Oak Edging 22 mm', item_group: 'Boards', base_unit: METRE, decimals: 2, preferred_supplier: 'S-1001' },
    { code: 'SCR-4X40', name: 'Wood Screw 4 × 40 mm', item_group: 'Hardware', base_unit: PIECE, decimals: 0, preferred_supplier: 'S-1003', barcode: '2000000000015' },
    { code: 'SCR-6X60', name: 'Wood Screw 6 × 60 mm', item_group: 'Hardware', base_unit: PIECE, decimals: 0, barcode: '2000000000039' },
    { code: 'DOW-8X40', name: 'Beech Dowel 8 × 40 mm', item_group: 'Hardware', base_unit: PIECE, decimals: 0 },
    { code: 'HNG-35', name: 'Concealed Hinge 35 mm', item_group: 'Hardware', base_unit: PIECE, decimals: 0, preferred_supplier: 'S-1004' },
    { code: 'RUN-450', name: 'Drawer Runner 450 mm', item_group: 'Hardware', base_unit: PAIR, decimals: 0, description: 'Left and right, with screws.', ...boughtByNeed(6) },
    { code: 'HDL-128', name: 'Brass Handle 128 mm', item_group: 'Hardware', base_unit: PIECE, decimals: 0, preferred_supplier: 'S-1004', ...boughtByNeed(5) },
    { code: 'LEG-710', name: 'Steel Table Leg 710 mm', item_group: 'Hardware', base_unit: PIECE, decimals: 0, preferred_supplier: 'S-1004', ...boughtByNeed(7, { in_multiples_of: 4 }) },
    { code: 'OIL-NAT', name: 'Hardwax Oil Natural', item_group: 'Oil and Glue', base_unit: LITRE, decimals: 3, batch_tracked: true, preferred_supplier: 'S-1005' },
    { code: 'OIL-WHT', name: 'Hardwax Oil White', item_group: 'Oil and Glue', base_unit: LITRE, decimals: 3, batch_tracked: true },
    { code: 'GLU-WOOD', name: 'Wood Glue', item_group: 'Oil and Glue', base_unit: KILOGRAM, decimals: 3, batch_tracked: true, preferred_supplier: 'S-1006' },
    { code: 'GLU-CONT', name: 'Contact Adhesive', item_group: 'Oil and Glue', base_unit: KILOGRAM, decimals: 3, batch_tracked: true, inspect_when_received: 'Glue, Before It Is Used' },
    { code: 'GLU-CONT-05', name: 'Contact Adhesive in a Bottle 0.5 kg', item_group: 'Oil and Glue', base_unit: PIECE, decimals: 0, batch_tracked: true, tax_rate: RATE.sales, description: 'Filled from the can, for the shop.' },
    { code: 'PCK-DESK', name: 'Flat Carton for Desks', item_group: 'Packaging', base_unit: PIECE, decimals: 0, preferred_supplier: 'S-1007' },
    { code: 'PCK-FILM', name: 'Stretch Film', item_group: 'Packaging', base_unit: ROLL, decimals: 0 },
    { code: 'DSK-120', name: 'Oak Desk 120 cm', item_group: 'Desks and Tables', base_unit: PIECE, decimals: 0, tax_rate: RATE.sales, barcode: '2000000000053', inspect_when_returned: 'Returned Furniture' },
    { code: 'DSK-120-2', name: 'Oak Desk 120 cm, Second Quality', item_group: 'Desks and Tables', base_unit: PIECE, decimals: 0, tax_rate: RATE.sales, description: 'With a scratch or a dent. Sold in the shop at a lower price.' },
    { code: 'DSK-160', name: 'Oak Desk 160 cm', item_group: 'Desks and Tables', base_unit: PIECE, decimals: 0, tax_rate: RATE.sales, barcode: '2000000000060', planned_by: 'need', get_it_by: 'making', days_to_get_it: 5 },
    { code: 'TBL-180', name: 'Dining Table 180 cm', item_group: 'Desks and Tables', base_unit: PIECE, decimals: 0, tax_rate: RATE.sales, barcode: '2000000000077' },
    { code: 'CHR-OAK', name: 'Oak Chair', item_group: 'Chairs', base_unit: PIECE, decimals: 0, tax_rate: RATE.sales, barcode: '2000000000084' },
    { code: 'CHR-UPH', name: 'Upholstered Chair', item_group: 'Chairs', base_unit: PIECE, decimals: 0, tax_rate: RATE.sales, barcode: '2000000000091' },
    { code: 'CHR-FLD', name: 'Folding Chair', item_group: 'Chairs', base_unit: PIECE, decimals: 0, tax_rate: RATE.sales, barcode: '2000000000107', active: false, description: 'No longer made. What is left is sold in the shop.' },
    { code: 'SHF-5', name: 'Bookcase with Five Shelves', item_group: 'Storage', base_unit: PIECE, decimals: 0, tax_rate: RATE.sales, barcode: '2000000000114' },
    { code: 'CAB-2D', name: 'Cabinet with Two Doors', item_group: 'Storage', base_unit: PIECE, decimals: 0, tax_rate: RATE.sales, barcode: '2000000000121' },
  ],
});

const units = defineSeed(ItemUnit, {
  env,
  externalId: ['item', 'unit'],
  records: [
    { item: 'BRD-OAK-18', unit: PALLET, base_units_per_unit: 40 },
    { item: 'BRD-BIR-12', unit: PALLET, base_units_per_unit: 60 },
    { item: 'BRD-MDF-18', unit: PALLET, base_units_per_unit: 40 },
    { item: 'EDG-OAK-22', unit: ROLL, base_units_per_unit: 50 },
    { item: 'SCR-4X40', unit: BOX, base_units_per_unit: 200, barcode: '2000000000022' },
    { item: 'SCR-4X40', unit: CARTON, base_units_per_unit: 2400 },
    { item: 'SCR-6X60', unit: BOX, base_units_per_unit: 100, barcode: '2000000000046' },
    { item: 'DOW-8X40', unit: BAG, base_units_per_unit: 500 },
    { item: 'HNG-35', unit: BOX, base_units_per_unit: 50 },
    { item: 'RUN-450', unit: CARTON, base_units_per_unit: 10 },
    { item: 'HDL-128', unit: BOX, base_units_per_unit: 25 },
    { item: 'LEG-710', unit: CARTON, base_units_per_unit: 4 },
    { item: 'OIL-NAT', unit: US_GALLON, base_units_per_unit: 3.78541 },
    { item: 'OIL-NAT', unit: DRUM, base_units_per_unit: 20 },
    { item: 'OIL-WHT', unit: US_GALLON, base_units_per_unit: 3.78541 },
    { item: 'GLU-WOOD', unit: BOTTLE, base_units_per_unit: 0.75 },
    { item: 'GLU-WOOD', unit: DRUM, base_units_per_unit: 25 },
    { item: 'GLU-CONT', unit: BOTTLE, base_units_per_unit: 0.65 },
    { item: 'GLU-CONT-05', unit: KILOGRAM, base_units_per_unit: 2 },
    { item: 'PCK-DESK', unit: BUNDLE, base_units_per_unit: 10 },
    { item: 'PCK-FILM', unit: CASE, base_units_per_unit: 6 },
  ],
});

// The keepers are the demo staff of objectstack.config.ts.
const warehouses = defineSeed(Warehouse, {
  env,
  externalId: 'code',
  records: [
    { code: 'WORKSHOP', name: 'Main Warehouse', keeper: 'Dana Whitfield', address: { street: '14 Maple Lane', city: 'Millbrook', state: 'VT', postalCode: '05999', countryCode: 'US' } },
    { code: 'STORE', name: 'Shop', keeper: 'Marcus Reyes', address: { street: '2 Market Square', city: 'Millbrook', state: 'VT', postalCode: '05999', countryCode: 'US' } },
    // For what customers send back, so that a broken desk is not reserved for the next customer. Nor does the plan count on it.
    { code: 'RETURNS', name: 'Returns', keeper: 'Dana Whitfield', planned: 'not_at_all', address: { street: '14 Maple Lane', city: 'Millbrook', state: 'VT', postalCode: '05999', countryCode: 'US' } },
  ],
});

const suppliers = defineSeed(Supplier, {
  env,
  externalId: 'code',
  records: [
    { code: 'S-1001', name: 'Northwood Panel Mill', contact_person: 'Ellen Marsh', phone: '+1 802 555 0101', email: 'orders@northwood-panel.example', currency: 'USD', payment_terms: TERMS.month, tax_number: '00-4100101', billing_address: { street: '800 Sawmill Road', city: 'Pinefield', state: 'ME', postalCode: '04999', countryCode: 'US' } },
    { code: 'S-1002', name: 'Lakeside Plywood', contact_person: 'Tom Okafor', phone: '+1 802 555 0102', email: 'sales@lakeside-ply.example', currency: 'USD', payment_terms: TERMS.month, tax_number: '00-4100102', billing_address: { street: '31 Harbor Road', city: 'Lakeside', state: 'NH', postalCode: '03999', countryCode: 'US' } },
    { code: 'S-1003', name: 'Fernhill Fasteners', contact_person: 'Grace Lindgren', phone: '+1 802 555 0103', email: 'orders@fernhill.example', currency: 'USD', payment_terms: TERMS.month, tax_number: '00-4100103', billing_address: { street: '5 Foundry Street', city: 'Fernhill', state: 'MA', postalCode: '01999', countryCode: 'US' } },
    { code: 'S-1004', name: 'Alder & Finch Fittings', contact_person: 'Samir Haddad', phone: '+1 802 555 0104', email: 'trade@alderfinch.example', currency: 'USD', payment_terms: TERMS.monthEnd, tax_number: '00-4100104', billing_address: { street: '77 Brassworks Avenue', city: 'Easton Mills', state: 'CT', postalCode: '06999', countryCode: 'US' } },
    { code: 'S-1005', name: 'Hartmann Holzöle', contact_person: 'Jutta Hartmann', phone: '+49 30 5550105', email: 'export@hartmann-oele.example', currency: 'EUR', payment_terms: TERMS.month, tax_number: 'DE000000105', billing_address: { street: 'Werkstraße 12', city: 'Eichenau', postalCode: '99999', countryCode: 'DE' } },
    { code: 'S-1006', name: 'Ostwick Adhesives', contact_person: 'Paula Reis', phone: '+1 802 555 0106', email: 'service@ostwick.example', currency: 'USD', payment_terms: TERMS.month, tax_rate: RATE.paid, tax_number: '00-4100106', billing_address: { street: '240 Industrial Way', city: 'Graniteville', state: 'NY', postalCode: '12999', countryCode: 'US' } },
    { code: 'S-1007', name: 'Greenfold Packaging', contact_person: 'Owen Blake', phone: '+1 802 555 0107', email: 'orders@greenfold.example', currency: 'USD', payment_terms: TERMS.month, tax_rate: RATE.paid, tax_number: '00-4100107', billing_address: { street: '19 Paper Mill Lane', city: 'Riverton Falls', state: 'VT', postalCode: '05998', countryCode: 'US' } },
    { code: 'S-1008', name: 'Old Quarry Metalworks', contact_person: 'Irene Castell', phone: '+1 802 555 0108', email: 'office@oldquarry.example', currency: 'USD', payment_terms: TERMS.month, active: false, billing_address: { street: '3 Quarry Hill', city: 'Stonebridge', state: 'VT', postalCode: '05997', countryCode: 'US' } },
  ],
});

const customers = defineSeed(Customer, {
  env,
  externalId: 'code',
  records: [
    { code: 'C-2001', name: 'Birch & Bloom Interiors', contact_person: 'Naomi Feld', phone: '+1 802 555 0121', email: 'studio@birchbloom.example', currency: 'USD', payment_terms: TERMS.month, tax_rate: RATE.exempt, tax_number: '00-5200201', billing_address: { street: '48 Garden Street', city: 'Millbrook', state: 'VT', postalCode: '05999', countryCode: 'US' }, delivery_address: { street: '6 Depot Road, Unit C', city: 'Millbrook', state: 'VT', postalCode: '05999', countryCode: 'US' } },
    { code: 'C-2002', name: 'Summit Coworking', contact_person: 'Luis Ortega', phone: '+1 802 555 0122', email: 'facilities@summit-cowork.example', currency: 'USD', payment_terms: TERMS.month, tax_number: '00-5200202', billing_address: { street: '900 Summit Avenue', city: 'Burlworth', state: 'VT', postalCode: '05996', countryCode: 'US' }, delivery_address: { street: '900 Summit Avenue, Dock 2', city: 'Burlworth', state: 'VT', postalCode: '05996', countryCode: 'US' } },
    { code: 'C-2003', name: 'Millbrook Public Library', contact_person: 'Agnes Doyle', phone: '+1 802 555 0123', email: 'admin@millbrook-library.example', currency: 'USD', payment_terms: TERMS.month, tax_rate: RATE.exempt, billing_address: { street: '1 Library Place', city: 'Millbrook', state: 'VT', postalCode: '05999', countryCode: 'US' } },
    { code: 'C-2004', name: 'The Copper Kettle Café', contact_person: 'Mina Sato', phone: '+1 802 555 0124', email: 'hello@copperkettle.example', currency: 'USD', payment_terms: TERMS.now, billing_address: { street: '22 Market Square', city: 'Millbrook', state: 'VT', postalCode: '05999', countryCode: 'US' } },
    { code: 'C-2005', name: 'Hollis Dental Practice', contact_person: 'Peter Hollis', phone: '+1 802 555 0125', email: 'office@hollis-dental.example', currency: 'USD', payment_terms: TERMS.month, billing_address: { street: '310 Elm Street', city: 'Burlworth', state: 'VT', postalCode: '05996', countryCode: 'US' } },
    { code: 'C-2006', name: 'Lantern House Hotel', contact_person: 'Claire Dubois', phone: '+1 802 555 0126', email: 'purchasing@lanternhouse.example', currency: 'USD', payment_terms: TERMS.monthEnd, tax_number: '00-5200206', billing_address: { street: '75 Lakeshore Drive', city: 'Lakeside', state: 'NH', postalCode: '03999', countryCode: 'US' }, delivery_address: { street: '75 Lakeshore Drive, Service Entrance', city: 'Lakeside', state: 'NH', postalCode: '03999', countryCode: 'US' } },
    { code: 'C-2007', name: 'Quillwater Home Stores', contact_person: 'Joel Amsel', phone: '+1 802 555 0127', email: 'buying@quillwater-home.example', currency: 'USD', payment_terms: TERMS.twoMonths, tax_rate: RATE.exempt, tax_number: '00-5200207', billing_address: { street: '1200 Commerce Boulevard', city: 'Easton Mills', state: 'CT', postalCode: '06999', countryCode: 'US' }, delivery_address: { street: '44 Freight Road', city: 'Easton Mills', state: 'CT', postalCode: '06998', countryCode: 'US' } },
    { code: 'C-2008', name: 'Atelier Corvane', contact_person: 'Hélène Corvane', phone: '+33 1 55 50 01 28', email: 'achats@atelier-corvane.example', currency: 'EUR', payment_terms: TERMS.month, tax_rate: RATE.exempt, tax_number: 'FR00000000128', billing_address: { street: '8 rue des Ateliers', city: 'Valbourg', postalCode: '99998', countryCode: 'FR' } },
    { code: 'C-2009', name: 'Riverside School District', contact_person: 'Ruth Abara', phone: '+1 802 555 0129', email: 'supplies@riverside-schools.example', currency: 'USD', payment_terms: TERMS.month, tax_rate: RATE.exempt, billing_address: { street: '60 School Road', city: 'Riverton Falls', state: 'VT', postalCode: '05998', countryCode: 'US' } },
    { code: 'C-2010', name: 'Pace Event Rentals', contact_person: 'Dmitri Pace', phone: '+1 802 555 0130', email: 'ops@pace-events.example', currency: 'USD', payment_terms: TERMS.now, active: false, billing_address: { street: '15 Fairground Way', city: 'Graniteville', state: 'NY', postalCode: '12999', countryCode: 'US' } },
  ],
});

/** Written in this order, because a seed names what an earlier one has created. */
export const masterData: Seed[] = [...ratesAndTerms, ...inspectionPlans, groups, items, units, warehouses, suppliers, customers];
