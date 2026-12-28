/** What bills, payments and costs look up: exchange rates, tax rates, payment terms, categories and money accounts of docs/stages/03/design.md. */
import { parseDecimal, PLACES } from './decimal';
import { ADMINISTRATOR, type PermissionSet } from './roles';
import { divide } from './sharing';
import { compare, keyOf, refuse, type Day, type Decimal, type Stock } from './stock';
import { currencyDecimals, type Trade } from './trade';

/** `buys`: how much of the currency one unit of the company currency buys, from this day on. */
export interface ExchangeRate { currency: string; from: Day; buys: Decimal }
export interface TaxRate {
  code: string;
  /** 0 to 100, with at most 3 decimals. */
  percent: Decimal;
  /** *Counts as cost*. */
  isCost?: boolean;
  /** An inactive one stays on the lines that have it, and is given to nothing else (rule 53). */
  active?: boolean;
}
export interface Terms { code: string; days: number; fromMonthEnd?: boolean }
/** What a bill line without goods is for. */
export interface Category { code: string; account?: string }
/** Accounts in the accounting software for the items of a group. Left out, those of the nearest group above hold. */
export interface GroupAccounts { sales?: string; purchases?: string }
/** `account`: that in the accounting software. */
export interface MoneyAccount { code: string; kind?: 'bank' | 'cash' | 'card' | 'other'; currency: string; account?: string }

/** An exchange rate exactly: `digits` ÷ `scale` of the currency for one unit of the company currency. `buys` is the same as it was entered. */
export interface Exchange { digits: bigint; scale: bigint; buys: Decimal }

const DAY = 86_400_000;
export const addDays = (day: Day, days: number): Day => new Date(Date.parse(day) + days * DAY).toISOString().slice(0, 10);
/** The smallest amount of a currency. */
export const cent = (currency: string) => 10n ** BigInt(PLACES - currencyDecimals(currency));

export type MoneyData = ReturnType<typeof createMoneyData>;

export function createMoneyData({ allow, known, answer, items, itemOf, parentGroups, billing }: Stock['inside'], { customers, suppliers }: Trade['inside'], homeCurrency: string) {
  const exchangeRates = new Map<string, ExchangeRate & Exchange>();
  const taxRates = new Map<string, { code: string; percent: bigint; isCost: boolean; active: boolean; used: boolean }>();
  const terms = new Map<string, Terms>();
  const categories = new Map<string, Category>();
  const moneyAccounts = new Map<string, MoneyAccount>();
  const groupAccounts = new Map<string, GroupAccounts>();
  const settingsAccounts = new Map<string, string>();

  const exactly = (value: Decimal): Exchange => {
    const match = known(/^(\d+)(?:\.(\d+))?$/.exec(String(value)) ?? undefined, `an exchange rate of ${value}`);
    return { digits: BigInt(match[1] + (match[2] ?? '')), scale: 10n ** BigInt((match[2] ?? '').length), buys: value };
  };
  const ratesOf = (currency: string) => [...exchangeRates.values()].filter((one) => one.currency === currency).sort((a, b) => compare(a.from, b.from));

  const inside = {
    /** The rate in force on a day: the latest that began by then. */
    exchangeOn: (currency: string, day: Day): Exchange | undefined =>
      currency === homeCurrency ? { digits: 1n, scale: 1n, buys: '1' } : ratesOf(currency).filter(({ from }) => from <= day).at(-1),
    /** The first rate that began after a day. */
    exchangeAfter: (currency: string, day: Day): Exchange | undefined => ratesOf(currency).find(({ from }) => from > day),
    /** Whether a rate is in force on some day: *Reverse* needs one with the rate of the original (rule 59). */
    isKept: (currency: string, { digits, scale }: Exchange) => currency === homeCurrency || ratesOf(currency).some((one) => one.digits * scale === digits * one.scale),
    /** Rule 55. */
    toCompany: (amount: bigint, { digits, scale }: Exchange) => divide(amount * scale, digits, cent(homeCurrency)),
    taxRateOf: (code: string) => known(taxRates.get(code), `the tax rate ${code}`),
    /** Rule 53: the tax on an amount, or on the sum of several. */
    taxOn: (amount: bigint, rate: string, currency: string) =>
      divide(amount * known(taxRates.get(rate), `the tax rate ${rate}`).percent, 100n * 10n ** BigInt(PLACES), cent(currency)),
    termsOf: (code: string) => known(terms.get(code), `the terms ${code}`),
    categoryOf: (code: string) => known(categories.get(code), `the category ${code}`),
    moneyAccountOf: (code: string) => known(moneyAccounts.get(code), `the money account ${code}`),
    /** An account of Settings, by the name of its field, which stands for it while the field is empty. */
    inSettings: (field: string) => settingsAccounts.get(field) ?? field,
    /** The account of a goods line in an export. Stock items are bought to *cost of goods*. */
    accountOf: (side: 'sales' | 'purchase', code: string): string | null => {
      const { kind, group } = itemOf(code);
      if (side === 'purchase' && kind !== 'service') return 'cost of goods';
      for (let at = group; at !== undefined; at = parentGroups.get(at)) {
        const account = groupAccounts.get(at)?.[side === 'sales' ? 'sales' : 'purchases'];
        if (account !== undefined) return account;
      }
      return null;
    },
  };

  const calls = {
    saveExchangeRate: (rate: ExchangeRate, by: PermissionSet[] = ADMINISTRATOR) => answer(() => {
      allow(by, 'write terms, rates and accounts');
      exchangeRates.set(keyOf(rate.currency, rate.from), { ...rate, ...exactly(rate.buys) });
    }),
    exchangeRates: () => [...exchangeRates.values()].map(({ currency, from, buys }): ExchangeRate => ({ currency, from, buys })).sort((a, b) => compare(a.from, b.from)),
    /** The percentage and *counts as cost* stay once a bill was posted or an order confirmed with the rate. */
    saveTaxRate: ({ code, percent, isCost = false, active = true }: TaxRate, by: PermissionSet[] = ADMINISTRATOR) => answer(() => {
      allow(by, 'write terms, rates and accounts');
      const exact = parseDecimal(percent);
      if (exact === null || exact % 100n !== 0n || exact < 0n || exact > 100n * 10n ** BigInt(PLACES)) {
        return refuse('document', `Not a percentage from 0 to 100 with at most 3 decimals: ${percent}`);
      }
      const before = taxRates.get(code);
      if (before?.used && (before.percent !== exact || before.isCost !== isCost)) refuse('document', `A posted bill or an order uses ${code}`);
      const counts = Object.entries({ customer: customers, supplier: suppliers, item: items })
        .map(([name, all]) => ({ name, count: [...all.values()].filter(({ taxRate }) => taxRate === code).length })).filter(({ count }) => count > 0);
      if (!active && counts.length > 0) refuse(53, `${code} is still named by ${counts.map(({ name, count }) => `${count} ${name}${count === 1 ? '' : 's'}`).join(', ')}`);
      taxRates.set(code, { code, percent: exact, isCost, active, used: before?.used ?? false });
    }),
    saveTerms: (given: Terms, by: PermissionSet[] = ADMINISTRATOR) => answer(() => {
      allow(by, 'write terms, rates and accounts');
      terms.set(given.code, { ...given });
    }),
    saveCategory: (category: Category, by: PermissionSet[] = ADMINISTRATOR) => answer(() => {
      allow(by, 'write terms, rates and accounts');
      categories.set(category.code, { ...category });
    }),
    saveSettingsAccounts: (accounts: Record<string, string>) => {
      for (const [field, account] of Object.entries(accounts)) settingsAccounts.set(field, account);
    },
    saveGroupAccounts: (group: string, accounts: GroupAccounts) => void groupAccounts.set(group, { ...accounts }),
    saveMoneyAccount: (account: MoneyAccount, by: PermissionSet[] = ADMINISTRATOR) => answer(() => {
      allow(by, 'write terms, rates and accounts');
      moneyAccounts.set(account.code, { ...account });
    }),
  };
  billing.isTaxRateActive = (code) => taxRates.get(code)?.active !== false;
  billing.checkTaxRate = (code) => {
    if (typeof code === 'string' && !billing.isTaxRateActive(code)) refuse(53, `${code} is inactive`);
  };
  return { calls, inside };
}
