import { defineSeed, type Seed } from '@objectstack/spec/data';
import { CustomerAddress } from '../../objects/customer-address.object.js';
import { Item } from '../../objects/item.object.js';
import { SalesPrice } from '../../objects/sales-price.object.js';
import { SupplierItem } from '../../objects/supplier-item.object.js';
import { RATE } from '../money/master-data.js';

// What Maple Lane Furniture charges and is charged. The dates are fixed, because each boot looks for a price by its date.
const env: Seed['env'] = ['dev'];

const PIECE = 'H87';
const PAIR = 'PR';
const METRE = 'MTR';
const LITRE = 'LTR';
const KILOGRAM = 'KGM';
const HOUR = 'HUR';
const BOTTLE = 'XBO';
const BOX = 'XBX';
const CASE = 'XCS';
const DRUM = 'XDR';

const services = defineSeed(Item, {
  env,
  externalId: 'code',
  records: [
    { code: 'SRV-DLV', name: 'Delivery to the Door', kind: 'service', base_unit: PIECE, decimals: 0, tax_rate: RATE.sales, description: 'One trip, up to 60 km from Millbrook.' },
    { code: 'SRV-ASM', name: 'Assembly on Site', kind: 'service', base_unit: HOUR, decimals: 2, tax_rate: RATE.sales, description: 'One fitter, with tools.' },
    { code: 'SRV-CNC', name: 'Cutting by the Panel Mill', kind: 'service', base_unit: HOUR, decimals: 2, description: 'Bought from the mill when our own saw is busy.' },
  ],
});

const YEAR = '2026-01-01';
const SUMMER = '2026-07-01';
// Two lists, because a row with an empty part of its key is not loaded: a price for everybody names no customer.
const pricesForEverybody = defineSeed(SalesPrice, {
  env,
  externalId: ['item', 'unit', 'currency', 'valid_from'],
  records: [
    ...(
      [
        ['DSK-120', PIECE, 389],
        ['DSK-120-2', PIECE, 289],
        ['DSK-160', PIECE, 489],
        ['TBL-180', PIECE, 749],
        ['CHR-OAK', PIECE, 129],
        ['CHR-UPH', PIECE, 169],
        ['CHR-FLD', PIECE, 39],
        ['SHF-5', PIECE, 219],
        ['CAB-2D', PIECE, 329],
        ['OIL-NAT', LITRE, 24.5],
        ['GLU-CONT-05', PIECE, 6.9],
        ['SCR-4X40', PIECE, 0.05],
        ['SCR-4X40', BOX, 8.9], // a whole box is cheaper than 200 screws
        ['SRV-DLV', PIECE, 65],
        ['SRV-ASM', HOUR, 58],
      ] as const
    ).map(([item, unit, price]) => ({ item, unit, price, currency: 'USD', valid_from: YEAR })),
    // Desks have cost more since the summer. An order dated before keeps to the old price.
    { item: 'DSK-120', unit: PIECE, price: 409, currency: 'USD', valid_from: SUMMER },
    { item: 'DSK-160', unit: PIECE, price: 515, currency: 'USD', valid_from: SUMMER },
    // For the customer who pays in euros.
    { item: 'TBL-180', unit: PIECE, price: 690, currency: 'EUR', valid_from: YEAR },
    { item: 'CHR-OAK', unit: PIECE, price: 119, currency: 'EUR', valid_from: YEAR },
  ],
});
// What was agreed with one customer comes before what everybody pays.
const pricesOfCustomers = defineSeed(SalesPrice, {
  env,
  externalId: ['customer', 'item', 'unit', 'currency', 'valid_from'],
  records: [
    { customer: 'C-2007', item: 'CHR-OAK', unit: PIECE, price: 98, currency: 'USD', valid_from: YEAR },
    { customer: 'C-2007', item: 'SHF-5', unit: PIECE, price: 165, currency: 'USD', valid_from: YEAR },
    { customer: 'C-2009', item: 'DSK-120', unit: PIECE, price: 345, currency: 'USD', valid_from: YEAR },
  ],
});

const supplierItems = defineSeed(SupplierItem, {
  env,
  externalId: ['item', 'supplier'],
  records: [
    { supplier: 'S-1001', item: 'BRD-OAK-18', supplier_code: 'NW-OAK-18-A', unit: PIECE, price: 96.4, currency: 'USD' },
    { supplier: 'S-1001', item: 'BRD-MDF-18', supplier_code: 'NW-MDF-18-W', unit: PIECE, price: 41.75, currency: 'USD' },
    { supplier: 'S-1001', item: 'EDG-OAK-22', supplier_code: 'NW-EDGE-22', unit: METRE, price: 0.62, currency: 'USD' },
    { supplier: 'S-1001', item: 'SRV-CNC', unit: HOUR, price: 72, currency: 'USD' },
    { supplier: 'S-1002', item: 'BRD-BIR-12', supplier_code: '12-BB-2440', unit: PIECE, price: 38.9, currency: 'USD' },
    { supplier: 'S-1002', item: 'BRD-OAK-18', supplier_code: '18-OAK-2440', unit: PIECE, price: 99, currency: 'USD', received_without_inspection: true }, // a second source, a little dearer, whose panels were always good
    { supplier: 'S-1003', item: 'SCR-4X40', supplier_code: 'FF-440', unit: BOX, price: 4.2, currency: 'USD' },
    { supplier: 'S-1003', item: 'SCR-6X60', supplier_code: 'FF-660', unit: BOX, price: 5.35, currency: 'USD' },
    { supplier: 'S-1003', item: 'DOW-8X40', supplier_code: 'FF-D840', unit: PIECE, price: 0.018, currency: 'USD' },
    { supplier: 'S-1004', item: 'HNG-35', supplier_code: 'AF-H35', unit: BOX, price: 62.5, currency: 'USD' },
    { supplier: 'S-1004', item: 'RUN-450', supplier_code: 'AF-R450', unit: PAIR, price: 11.8, currency: 'USD' },
    { supplier: 'S-1004', item: 'HDL-128', supplier_code: 'AF-B128', unit: PIECE, price: 3.95, currency: 'USD' },
    { supplier: 'S-1005', item: 'OIL-NAT', supplier_code: 'HH-NATUR-20', unit: DRUM, price: 236, currency: 'EUR' },
    { supplier: 'S-1005', item: 'OIL-WHT', supplier_code: 'HH-WEISS', unit: LITRE, price: 13.4, currency: 'EUR' },
    { supplier: 'S-1006', item: 'GLU-WOOD', supplier_code: 'OA-D3', unit: KILOGRAM, price: 5.6, currency: 'USD' },
    { supplier: 'S-1006', item: 'GLU-CONT', supplier_code: 'OA-CT', unit: BOTTLE, price: 7.9, currency: 'USD' },
    // Ready in small bottles, which costs more than filling them from the drum.
    { supplier: 'S-1006', item: 'GLU-CONT-05', supplier_code: 'OA-CT5', unit: PIECE, price: 5.4, currency: 'USD' },
    { supplier: 'S-1007', item: 'PCK-DESK', supplier_code: 'GF-1650', unit: PIECE, price: 3.3, currency: 'USD' },
    { supplier: 'S-1007', item: 'PCK-FILM', supplier_code: 'GF-FILM', unit: CASE, currency: 'USD' }, // asked for with each order
  ],
});

const addresses = defineSeed(CustomerAddress, {
  env,
  externalId: ['customer', 'name'],
  records: [
    { customer: 'C-2002', name: 'Summit Coworking Lakeside', contact_person: 'Bea Lind', phone: '+1 802 555 0141', address: { street: '12 Ferry Landing', city: 'Lakeside', state: 'NH', postalCode: '03999', countryCode: 'US' } },
    { customer: 'C-2007', name: 'Quillwater Store Millbrook', contact_person: 'Arlo Penn', phone: '+1 802 555 0142', address: { street: '30 Market Square', city: 'Millbrook', state: 'VT', postalCode: '05999', countryCode: 'US' } },
    { customer: 'C-2009', name: 'Riverside Elementary School', contact_person: 'Janitor on duty', phone: '+1 802 555 0143', address: { street: '4 Orchard Lane', city: 'Riverton Falls', state: 'VT', postalCode: '05998', countryCode: 'US' } },
    { customer: 'C-2009', name: 'Riverside High School', contact_person: 'Janitor on duty', phone: '+1 802 555 0144', address: { street: '71 School Road', city: 'Riverton Falls', state: 'VT', postalCode: '05998', countryCode: 'US' } },
    { customer: 'C-2009', name: 'Old Gymnasium', active: false, address: { street: '9 Mill Pond Road', city: 'Riverton Falls', state: 'VT', postalCode: '05998', countryCode: 'US' } },
  ],
});

/** Services, sales prices, what suppliers ask, and further places to deliver to. */
export const prices: Seed[] = [services, pricesForEverybody, pricesOfCustomers, supplierItems, addresses];
