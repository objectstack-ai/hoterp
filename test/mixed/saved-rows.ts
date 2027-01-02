import { expect } from 'vitest';
import config from '../../objectstack.config';
import { demoCompany } from '../../src/data';
import { withoutShelves } from '../../src/data/shelves/shelves';
import { closedMonth } from '../../src/data/money/closed-month';
import type { Seed } from '@objectstack/spec/data';
import type { Shop } from '../outside/shop';
import { STAFF } from './maple-lane-outside';

type Row = Record<string, any>;
const DAY = 86_400_000;
const OBJECTS = config.objects!.map(({ name, fields }) => ({ name, fields: Object.entries(fields as Record<string, Row>).filter(([, { type }]) => type !== 'formula') }));
/** The number of a document, which names it in what is saved. */
const NUMBERS = ['movement_number', 'order_number', 'issue_number', 'report_number', 'receipt_number', 'run_number', 'inspection_number', 'hold_number', 'export_number', 'bill_number', 'entry_number'];
/** They name what they came from, and have a number of their own all the same. */
const OF_QUALITY = ['erp_inspection', 'erp_hold'];
/** A row belongs to the first of these that it has, and is named after it. The receipt comes before the order: a line of it names both. */
const PARENTS = ['bill', 'purchase_bill', 'cost_entry', 'work_order', 'stock_movement', 'purchase_receipt', 'sales_order', 'purchase_order', 'material_issue', 'report', 'hold', 'inspection'];
/** What ../../src/data/ does not hold: what a hook writes anew, the number of lines, which the platform counts, who is asked last, and what a document went on with, which is worked out from its lines where it is missing (src/logic/approvals/orders.ts). */
const LEFT_OUT = new Set(['words', 'slot', 'attempt', 'notice_title', 'notice_message', 'went_on_version', 'line_count']);

const LAST = new Set(closedMonth.map((seed) => JSON.stringify(seed)));
/** The demo company before the last step of its story, which closes and exports the first month, and before its goods were put on shelves. What comes before it is played on this. The config holds copies of the lists, so they are compared by what they say. */
export const beforeTheClosing = (seeds: typeof demoCompany) => {
  const loose = withoutShelves(seeds as Seed[]);
  const without = loose.filter((seed) => !LAST.has(JSON.stringify(seed)));
  expect(loose.length - without.length).toBe(LAST.size);
  return without.map((seed) => ({ ...seed, records: seed.records.map(({ accounting_export: _, ...row }) => row) }));
};

/** Every row of the app's own objects as it is now, by object and id. */
export const allRows = async (shop: Pick<Shop, 'rows'>) => {
  const all = new Map<string, Map<string, Row>>();
  for (const { name } of OBJECTS) all.set(name, new Map((await shop.rows(name)).map((row) => [row.id, row])));
  return all;
};
type AllRows = Awaited<ReturnType<typeof allRows>>;

/** What is not the same any more on rows that were there, but for when they were written last: `erp_item TUB-30: name`. */
export const changedRows = (before: AllRows, after: AllRows) =>
  [...before].flatMap(([object, rows]) => [...rows].flatMap(([id, row]) => {
    const now = after.get(object)!.get(id);
    const fields = Object.keys(row).filter((field) => !field.startsWith('updated_') && JSON.stringify(row[field]) !== JSON.stringify(now?.[field]));
    return now && !fields.length ? [] : [`${object} ${row.code ?? row.key ?? id}: ${now ? fields.join(', ') : 'gone'}`];
  }));

/**
 * The rows that are in `after` and not in `before`, as src/data/ loads them: days and moments counted back from the day that begins at `midnight`, codes in place of the ids of master data, ids of
 * their own that are the same each time, and no field that holds what a new row has anyway but the `key` it is found by. `also` are rows that were there and belong to it. `called` keeps the ids of
 * rows without a number apart from those of another file.
 */
export const savedRows = async (shop: Pick<Shop, 'rows'>, before: AllRows, after: AllRows, midnight: number, { also = [], called = 'outside' }: { also?: string[]; called?: string } = {}) => {
  const people = new Map<string, string>();
  for (const [role, name] of Object.entries(STAFF)) people.set((await shop.rows('sys_user', { email: `${role.toLowerCase()}@example.com` }))[0]!.id, name);
  // Who is responsible for something is named in src/data/ and signs in with an address of the demo company.
  for (const { id, name } of await shop.rows('sys_user')) if (Object.values(STAFF).includes(name)) people.set(id, name);
  const fixed = new Set(demoCompany.flatMap(({ records }) => records.map(({ id }) => id)).filter(Boolean));
  const names = new Map<string, string>();
  // What was there is named by its code or its name when its id is not written in src/data/.
  for (const rows of before.values()) for (const [id, row] of rows) names.set(id, fixed.has(id) ? id : (row.code ?? row.batch_number ?? row.name ?? id));

  const added = OBJECTS.map(({ name, fields }) => ({ name, fields, rows: [...after.get(name)!.values()].filter(({ id }) => !before.get(name)!.has(id) || also.includes(name)) })).filter(({ rows }) => rows.length);
  const codeOf = (id: unknown) => names.get(String(id)) ?? String(id);
  const counts = new Map<string, number>();
  const byParent = new Set(added.flatMap(({ name, rows }) => (NUMBERS.some((field) => rows[0]![field] != null && (!rows[0]!.source_object || OF_QUALITY.includes(name))) || name === 'erp_bill_of_materials' ? rows.map(({ id }) => id) : [])));
  const nameIt = (object: string, row: Row) => {
    const number = NUMBERS.map((field) => row[field]).find((value) => value != null);
    if (object === 'erp_plan') return row.id;
    if (object === 'erp_batch') return row.batch_number;
    if (object === 'erp_bill_of_materials') return `demo-bill-${codeOf(row.item)}-${row.version}`.toLowerCase();
    // Of the form that the loader takes as it is: src/data/posted-stock.ts.
    if (object === 'erp_production_report') return `00000000-0000-4000-8000-${row.report_number.slice(3).padStart(12, '0')}`;
    if (object === 'erp_purchase_bill') return `00000000-0000-4000-8002-${row.bill_number.slice(3).padStart(12, '0')}`;
    if (byParent.has(row.id)) return `maple_lane_${number.toLowerCase().replace('-', '_')}`;
    const parent = PARENTS.map((field) => row[field]).find((id) => byParent.has(id));
    const short = object.slice(4);
    if (row.operation_number != null) return `${names.get(parent)}-op-${row.operation_number}`;
    if (object === 'erp_purchase_bill_line') return `maple_lane_pb_${names.get(parent)!.slice(-6)}_${row.line_number}`;
    if (parent && row.line_number != null) return `${names.get(parent)}_${row.line_number}`;
    if (parent && object === 'erp_production_report_cost') return `${names.get(parent)}-cost`;
    counts.set(object, (counts.get(object) ?? 0) + 1);
    return `maple_lane_${short}_${object.startsWith('erp_stock_') || called !== 'outside' ? `${called}_` : ''}${counts.get(object)}`;
  };
  /** Documents first, by their number, then what belongs to them. */
  const order = ({ rows }: (typeof added)[number]) => (byParent.has(rows[0]!.id) ? 0 : 1);
  const sorted = (object: string, rows: Row[]) => {
    const key = (row: Row) => [
      NUMBERS.map((field) => (row.source_object && !OF_QUALITY.includes(object) ? null : row[field])).find((value) => value != null) ?? '', object === 'erp_bill_of_materials' ? codeOf(row.item) : '',
      codeOf(PARENTS.map((field) => row[field]).find((id) => byParent.has(id)) ?? ''), String(row.posted_at ?? ''), String(row.operation_number ?? row.line_number ?? row.position ?? row.source_line_number ?? 0).padStart(5, '0'),
      String(row.kind ?? ''), String(row.item_code ?? (row.item ? codeOf(row.item) : '')), String(row.batch ? codeOf(row.batch) : ''), String(row.document ?? ''), String(row.needed_on ?? ''),
      // What is written for many documents at the same moment.
      ...['source_document_number', 'stock_ledger', 'value_date', 'sales_bill_line', 'purchase_order_line', 'receivable_entry', 'payable_entry', 'amount'].map((field) => String(row[field] ? codeOf(row[field]) : '')),
      ...['export_file', 'row_number'].map((field) => (row[field] == null ? '' : typeof row[field] === 'number' ? String(row[field]).padStart(5, '0') : codeOf(row[field]))),
    ].join('|');
    return [...rows].sort((a, b) => (key(a) < key(b) ? -1 : 1));
  };
  added.sort((a, b) => order(a) - order(b));
  for (const { name, rows } of added) for (const row of sorted(name, rows)) names.set(row.id, nameIt(name, row));

  const ago = (moment: unknown) => Math.ceil((midnight - Date.parse(String(moment))) / DAY) || 0;
  const daysAgo = (date: string) => Math.round((midnight - Date.parse(date.slice(0, 10))) / DAY) || 0;
  const at = (moment: unknown) => `${ago(moment)} ${new Date(String(moment)).toISOString().slice(11, 19)}`;
  const inDays = (written: string) => written.replace(/\b\d{4}-\d\d-\d\d\b/g, (date) => `{{${daysAgo(date)}}}`);
  const value = (name: string, field: Row, stored: any): unknown => {
    if (stored == null || stored === '' || LEFT_OUT.has(name) || (field.defaultValue === stored && name !== 'key')) return undefined;
    if (field.type === 'boolean') return Boolean(stored) === Boolean(field.defaultValue) ? undefined : Boolean(stored);
    if (field.type === 'date') return daysAgo(String(stored));
    if (field.type === 'datetime') return at(stored);
    if (field.type === 'user') return people.get(stored) ?? expect.fail(`${stored} is nobody of the demo company`);
    if (names.has(stored)) return names.get(stored);
    // Figures that are kept as they were: the days and the records in them too.
    if (field.type === 'json') return JSON.parse(JSON.stringify(typeof stored === 'string' ? JSON.parse(stored) : stored), (_, one) => (typeof one !== 'string' ? one : names.get(one) ?? inDays(one)));
    if (Array.isArray(stored)) return stored.map((one) => names.get(one) ?? one);
    if (['lookup', 'master_detail'].includes(field.type)) return stored;
    return typeof stored === 'string' ? inDays(stored) : stored;
  };
  return Object.fromEntries(added.map(({ name, fields, rows }) => [name, sorted(name, rows).map((row) => ({
    ...(name === 'erp_plan' || name === 'erp_batch' ? {} : { id: names.get(row.id) }),
    ...Object.fromEntries(fields.map(([field, definition]) => [field, value(field, definition, row[field])]).filter(([, one]) => one !== undefined)),
    ...(name === 'erp_plan' ? {} : { created_at: at(row.created_at), created_by: people.get(row.created_by) }),
  }))])) as Record<string, Row[]>;
};
