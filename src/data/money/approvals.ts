import { defineSeed, type Seed } from '@objectstack/spec/data';
import { PurchaseBillLine } from '../../objects/purchase-bill-line.object.js';
import { PurchaseBillTax } from '../../objects/purchase-bill-tax.object.js';
import { PurchaseBill } from '../../objects/purchase-bill.object.js';
import { counted } from '../posted-stock.js';
import { RATE, TERMS } from './master-data.js';

// From what amount the accounts manager of Maple Lane Furniture wants to see payments, and bills without goods: rule 95 of docs/stages/03/design.md. That was agreed at the end of the two months, as the credit
// of the customers was (credit.ts), so nothing of the story in posted-money.json was approved. Three drafts wait for it: the last panels, the third table, and the repair of the glue press below.
const env: Seed['env'] = ['dev'];
const ABOVE = { approve_payments_above: 500, approve_bills_above: 1000 };
const WAITS = { erp_supplier_payment: 'SP-000006', erp_customer_payment: 'CP-000011' } as Record<string, string>;

// Rule 95a: the last cartons came wet, and their bill is overdue. It is below that amount, so only the hold makes a payment of it wait.
const HELD: Record<string, string> = { 'S-1007': 'Half of the cartons of the last delivery came wet. We wait for their credit.' };

export const withApprovals = (seeds: Seed[]): Seed[] =>
  seeds.map((seed) => {
    if (seed.object === 'erp_settings') return { ...seed, records: seed.records.map((row) => ({ ...row, ...ABOVE })) };
    if (seed.object === 'erp_supplier')
      return { ...seed, records: seed.records.map((row) => (HELD[String(row.code)] ? { ...row, payments_on_hold: true, payments_held_because: HELD[String(row.code)] } : row)) };
    const waits = WAITS[seed.object];
    return waits ? { ...seed, records: seed.records.map((row) => (row.payment_number === waits ? { ...row, approval: 'needed' } : row)) } : seed;
  });

/** After the bills of posted-money.json, whose numbers come before its own. 1,120.00 and 6 percent tax. */
const id = '00000000-0000-4000-8002-000000000012';
const exchange = { rate_date: 1, exchange_rate: 1 };
export const billForRepairs: Seed[] = [
  defineSeed(PurchaseBill, {
    env, externalId: 'id',
    records: counted([{
      id, bill_number: 'PB-000012', supplier: 'S-1006', supplier_bill_number: 'OA-90417', bill_date: 1, payment_terms: TERMS.month, due_date: -29, currency: 'USD', net: 1120, tax: 67.2, total: 1187.2, total_on_paper: 1187.2,
      company_amount: 1187.2, ...exchange, last_line_number: 1, approval: 'needed', note: 'The glue press, repaired in our workshop.', created_at: '1 09:40:00', created_by: 'Edith Varga',
    }]),
  }),
  defineSeed(PurchaseBillLine, {
    env, externalId: 'id',
    records: counted([{ id: 'maple_lane_pb_000012_1', purchase_bill: id, line_number: 1, category: 'Repairs', description: 'Repair of the glue press', price: 1120, amount: 1120, company_amount: 1120, tax_rate: RATE.paid, ...exchange }]),
  }),
  defineSeed(PurchaseBillTax, { env, externalId: 'id', records: counted([{ id: 'maple_lane_pb_000012_tax_6', purchase_bill: id, tax_rate: RATE.paid, percentage: 6, taxed_amount: 1120, tax: 67.2 }]) }),
];
