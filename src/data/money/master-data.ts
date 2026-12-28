import { defineSeed, type Seed } from '@objectstack/spec/data';
import { BillCategory } from '../../objects/bill-category.object.js';
import { MoneyAccount } from '../../objects/money-account.object.js';
import { PaymentTerms } from '../../objects/payment-terms.object.js';
import { TaxRate } from '../../objects/tax-rate.object.js';

// What Accounts at Maple Lane Furniture has set up. The names, numbers and rates are made up.
const env: Seed['env'] = ['dev'];

/** The customers, suppliers and items of master-data.ts name them by these ids. An order keeps its sums by the id of the rate, so a rate has one that is the same each time. */
export const RATE = { sales: 'maple_lane_rate_sales', exempt: 'maple_lane_rate_exempt', paid: 'maple_lane_rate_paid' };
export const TERMS = { now: 'maple_lane_terms_now', month: 'maple_lane_terms_30', twoMonths: 'maple_lane_terms_60', monthEnd: 'maple_lane_terms_month_end' };

/** They stand before the customers, suppliers and items. */
export const ratesAndTerms: Seed[] = [
  defineSeed(TaxRate, {
    env,
    externalId: 'id',
    records: [
      { id: RATE.sales, name: 'Sales Tax 6%', percentage: 6 },
      // For schools, libraries and shops that sell on, and for customers abroad.
      { id: RATE.exempt, name: 'Exempt', percentage: 0 },
      // On what the company uses up itself. Nobody pays it back.
      { id: RATE.paid, name: 'Sales Tax Paid 6%', percentage: 6, counts_as_cost: true },
    ],
  }),
  defineSeed(PaymentTerms, {
    env,
    externalId: 'id',
    records: [
      { id: TERMS.now, name: 'Due at Once', days: 0 },
      { id: TERMS.month, name: '30 Days', days: 30 },
      { id: TERMS.twoMonths, name: '60 Days', days: 60 },
      { id: TERMS.monthEnd, name: '10 Days from the End of the Month', days: 10, from_end_of_month: true },
    ],
  }),
];

export const moneyMasterData: Seed[] = [
  // The company's currency, as Setup › Company Settings › Language & Region writes it. Without one no bill can be saved. ⛔ Only for the demo company: a real one chooses its own, once.
  { object: 'sys_setting', env, externalId: ['namespace', 'key', 'scope'], mode: 'ignore', records: [{ namespace: 'localization', key: 'currency', scope: 'tenant', value: 'USD' }] } as Seed,
  defineSeed(BillCategory, { env, externalId: 'name', records: ['Freight', 'Packaging', 'Repairs', 'Rent', 'Office'].map((name) => ({ name })) }),
  // The figures of a closing keep the ids of the accounts.
  defineSeed(MoneyAccount, {
    env,
    externalId: 'name',
    records: [
      { id: 'maple_lane_account_checking', name: 'Checking Account', kind: 'bank', currency: 'USD' },
      { id: 'maple_lane_account_euro', name: 'Euro Account', kind: 'bank', currency: 'EUR' },
      { id: 'maple_lane_account_card', name: 'Company Card', kind: 'card', currency: 'USD' },
      { id: 'maple_lane_account_cash', name: 'Cash in the Shop', kind: 'cash', currency: 'USD' },
    ],
  }),
  // For Hartmann Holzöle and Atelier Corvane. The dates are fixed, because each boot looks for a rate by its date.
  {
    object: 'sys_exchange_rate',
    env,
    externalId: ['currency', 'effective_date'],
    records: [
      { currency: 'EUR', rate: 0.92, effective_date: '2026-01-01' },
      { currency: 'EUR', rate: 0.9, effective_date: '2026-07-01' },
    ],
  } as Seed,
];
