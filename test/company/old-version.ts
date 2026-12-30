import { expect } from 'vitest';
import type { TestDatabase } from '../kit/database';
import { ACCOUNTS } from './company-data';
import { useFigures } from './figures';
import type { Month, Row } from './month';
import { sum } from './month';

/**
 * What the published version cannot do yet, and what stands for it until CT-28. This is the one place for that (docs/company-test/design.md, *The update*): the steps know nothing of it. ⛔ An assertion of the story is
 * never left out here only because it fails.
 *
 * It holds for one version. When a newer one is published, the month begins on that without any of this, and this file goes, with the four calls of it in update.test.ts and the entries marked "new:" in kept.ts.
 */
const HOLDS_FOR = 'v0.3.0';

/** Jobs that it does not have. It makes no export, and repairs nothing. */
const NO_JOBS = ['erp_work_on_exports', 'erp_clear_exports', 'erp_repair_lines'];
/** Tables that it does not have, which the reconciliation reads: no export, so no files and rows of one. */
const NO_TABLES = ['erp_export_file', 'erp_export_row', 'erp_work_order_cost', 'erp_production_loss'];
/** Settings that it does not have. Until CT-28 nobody pays a supplier, so nothing would be approved, and it books nothing. The accounts manager enters them after the update. */
const NO_SETTINGS = { approve_payments_above: 250, delivered_not_billed_account: ACCOUNTS.delivered_not_billed_account };

export const jobsOf = (tag: string, jobs: string[]) => (tag === HOLDS_FOR ? jobs.filter((job) => !NO_JOBS.includes(job)) : jobs);

/** The month as the published version can tell it. The records and their names are those of the month itself. */
export const asTold = (month: Month, tag: string): Month => {
  if (tag !== HOLDS_FOR) return month;
  // What a work order makes comes in without a cost there (stage 4, part 4C).
  useFigures('until 4C and 5C');

  const withoutTables = (query: TestDatabase['query']): TestDatabase['query'] => async (sql) => (NO_TABLES.some((table) => new RegExp(` from ${table}\\s*$`).test(sql)) ? [] : query(sql));
  const { database } = month.company;
  const company: Month['company'] = { ...month.company, database: { ...database, atOnce: (write) => database.atOnce(({ query }) => write({ query: withoutTables(query) })) } };

  const change: Month['change'] = (by, object, name, values) =>
    month.change(by, object, name, object === 'erp_settings' ? Object.fromEntries(Object.entries(values).filter(([field]) => !(field in NO_SETTINGS))) : values);

  // Its platform takes a button whose code names a field from whoever may not read the field, so to Production there is no *Confirm* of a purchase order. Now there is, and it says that the right is missing.
  const tried: Month['tried'] = async (by, object, action, ...rest) => {
    const answer = await month.tried(by, object, action, ...rest);
    if (by !== 'production' || action !== 'erp_confirm_purchase_order') return answer;
    expect(answer).toMatchObject({ ok: false, status: 404, code: 'RESOURCE_NOT_FOUND' });
    return { ...answer, status: 403, code: 'PERMISSION_DENIED' };
  };

  // It has the value ledger, but no report *Stock Value on a Day*. So the same person reads the rows, and they are added up here as the report does.
  const ask: Month['ask'] = async (by, dataset, selection) => {
    expect(dataset, 'a report that nobody asks for before the update').toBe('erp_value_ledger');
    const [{ dateRange: [from, to] }] = selection.timeDimensions as { dateRange: [string, string] }[];
    const answer = await month.day.people[by].call('GET', '/data/erp_value_ledger?limit=500');
    if (!answer.ok) return answer;
    const rows = (answer.data.records as Row[]).filter(({ value_date }) => value_date >= from && value_date <= to);
    expect(answer.data.records.length, 'rows read of the value ledger').toBeLessThan(500);
    const items = [...new Set(rows.map(({ item_code }) => item_code as string))];
    return { ...answer, data: { rows: items.map((item_code) => ({ item_code, value: sum(rows.filter((row) => row.item_code === item_code).map(({ amount }) => Number(amount))) })) } };
  };
  return Object.assign(Object.create(month) as Month, { company, change, tried, ask });
};

/** From the update on what work orders made has the cost of this version, also on the days before. */
export const costsOfThisVersion = () => useFigures();

/** After the update: what the accounts manager could not enter before. */
export const enterWhatWasMissing = async (month: Month, tag: string) => {
  if (tag !== HOLDS_FOR) return;
  const settings = await month.only('accountsManager', 'erp_settings');
  expect(Object.keys(NO_SETTINGS).filter((field) => settings[field] != null), 'settings that the update brought with a value').toEqual([]);
  await month.change('accountsManager', 'erp_settings', settings.id, NO_SETTINGS);
};
