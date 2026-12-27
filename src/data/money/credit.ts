import type { Seed } from '@objectstack/spec/data';

// What the accounts manager of Maple Lane Furniture lets its customers owe. The coworking company is above its limit: it has paid half of a bill that is overdue, and got more desks since. The school is near its own.
// The atelier is on hold until the money for its first bill is here, and six chairs stay reserved for it. The other customers have no limit.
const CREDIT: Record<string, { credit_limit?: number; on_hold?: boolean }> = {
  'C-2002': { credit_limit: 4500 },
  'C-2006': { credit_limit: 5000 },
  'C-2007': { credit_limit: 10000 },
  'C-2008': { on_hold: true },
  'C-2009': { credit_limit: 8000 },
};

/**
 * The customers with their credit. A record is loaded once, so this is no list of its own that comes after them. It is not in master-data.ts either: test/mixed/demo.test.ts plays the two months of the
 * story with those customers, and their credit was agreed at the end of it.
 */
export const withCredit = (seeds: Seed[]): Seed[] =>
  seeds.map((seed) => (seed.object === 'erp_customer' ? { ...seed, records: seed.records.map((customer) => ({ ...customer, ...CREDIT[String(customer.code)] })) } : seed));
