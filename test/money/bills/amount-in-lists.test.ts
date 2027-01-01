import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { day } from '../../fixtures/stock-company';
import { openAccountsOffice, type AccountsOffice } from '../accounts-office';

// The list of a cost entry shows of a line of a supplier's bill how much it is and what for. An amount without its currency, or without its last zeros, reads like another one.
let office: AccountsOffice;
beforeAll(async () => {
  office = await openAccountsOffice();
});
afterAll(() => office?.close());
beforeEach(() => office.empty());

it.each([
  ['USD', 45.5, '45.50 USD'], ['USD', 45, '45.00 USD'], ['USD', 0, '0.00 USD'], ['USD', 1234567.89, '1234567.89 USD'], ['EUR', 0.07, '0.07 EUR'],
  ['JPY', 46, '46 JPY'], ['JPY', 1000, '1000 JPY'],
  ['KWD', 0.3, '0.300 KWD'], ['KWD', 12.34, '12.340 KWD'], ['KWD', 1.005, '1.005 KWD'], ['KWD', 7, '7.000 KWD'],
])('in %s, %s reads %s', async (currency, price, says) => {
  if (currency !== 'USD') await office.exchange(currency, 2, day(-9));
  const draft = await office.draftPurchaseBill({ currency, lines: [{ price }] });
  const { data } = await office.call('accounts', 'GET', `/data/erp_purchase_bill_line/${draft.lines[0]}`);
  expect(data.record.amount_and_what_for).toBe(`${says} · Freight`);
});
