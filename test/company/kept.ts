import type { TestDatabase } from '../kit/database';

/** Of each table its rows by their id, and of each row its columns as text. */
export type Kept = Map<string, Map<string, Record<string, string | null>>>;

/** What a company has at CT-28 and an update must not touch: every posted document with its lines, the ledgers, the open items with their entries, the orders and work orders, the inspections with what was found and decided, and what items, work orders and outside work cost. */
export const HAS_ROWS = [
  'erp_stock_movement', 'erp_stock_movement_line', 'erp_purchase_receipt', 'erp_purchase_receipt_line', 'erp_delivery', 'erp_delivery_line', 'erp_material_issue', 'erp_material_issue_line', 'erp_production_report',
  'erp_purchase_bill', 'erp_purchase_bill_line', 'erp_purchase_bill_tax', 'erp_customer_payment', 'erp_customer_payment_line', 'erp_cost_entry', 'erp_cost_entry_line',
  'erp_stock_ledger', 'erp_stock_balance', 'erp_value_ledger', 'erp_receivable', 'erp_receivable_entry', 'erp_payable', 'erp_payable_entry',
  'erp_sales_order', 'erp_sales_order_line', 'erp_purchase_order', 'erp_purchase_order_line', 'erp_work_order', 'erp_work_order_material', 'erp_work_order_operation',
  'erp_inspection', 'erp_inspection_check', 'erp_hold', 'erp_hold_decision',
  'erp_item_cost', 'erp_work_order_cost', 'erp_outside_cost',
];

/** Fields that this version adds to rows that were there, or is meant to fill in, each with the reason. ⛔ Of these too only an empty value may change. An entry begins with "new:" and goes when its version is published. */
const MAY_BE_FILLED_IN: Record<string, string> = {
  'erp_purchase_order_line.takes_quantity': 'new: what the line takes of a blanket order, which is nothing on every line from before (rule 325)',
  'erp_sales_order_line.takes_quantity': 'new: what the line takes of a blanket order, which is nothing on every line from before (rule 325)',
  'erp_purchase_order.to_go_on': 'new: whether it is approved and has not gone on yet, which is no on every document from before (rule 348)',
  'erp_sales_order.to_go_on': 'new: whether it is approved and has not gone on yet, which is no on every document from before (rule 348)',
  'erp_purchase_request.to_go_on': 'new: whether it is approved and has not gone on yet, which is no on every document from before (rule 348)',
  'erp_stock_movement.to_go_on': 'new: whether it is approved and has not gone on yet, which is no on every document from before (rule 348)',
  'erp_settings.remind_stock_after': 'new: after how many days the stock manager is reminded to close, which is 45 where there was none (rule 411)',
  'erp_settings.remind_accounts_after': 'new: the same for accounts (rule 411)',
  'erp_settings.own_documents_too': 'new: whether approvers decide their own documents, which is no in every company from before (rule 345)',
  'erp_delivery_line.shelf_place': 'new: a line from before is not on a shelf (rule 382)',
  'erp_material_issue_line.shelf_place': 'new: a line from before is not on a shelf (rule 382)',
  'erp_purchase_receipt_line.shelf_place': 'new: a line from before is not on a shelf (rule 382)',
  'erp_stock_movement_line.shelf_place': 'new: a line from before is not on a shelf (rule 382)',
  'erp_stock_count_line.shelf_place': 'new: a line from before is not on a shelf (rule 382)',
  'erp_warehouse.has_shelves': 'new: no warehouse from before has shelves (rule 381)',
};
/** When a job was last at something: no part of what was posted, and written anew after a restart too. ⛔ Only such moments, never an amount, a quantity or a state, and only forward: one that became empty or earlier is a difference. */
const MOVES_ON: Record<string, string> = {
  'erp_item_cost.valued_through': 'the costing job writes it whenever it values the item',
  'erp_item_cost.looked_at': 'the same, and when the item still waits for an exchange rate',
  'erp_item_cost.updated_at': 'the platform writes it with every change of the row, whose other fields are compared',
  'erp_work_order_cost.looked_at': 'the costing job looks at an order again that was changed up to two minutes before it last did',
  'erp_work_order_cost.updated_at': 'the platform writes it with every change of the row, whose other fields are compared',
  'erp_job_turn.taken_at': 'each run of the costing job takes the turn anew (#925)',
  'erp_job_turn.updated_at': 'the platform writes it with every change of the row, whose other fields are compared',
};
/** Tables that may get rows by the update alone, each with the reason. */
const MAY_GET_ROWS: Record<string, string> = {
  erp_value_ledger: 'the costing job corrects a value by a row of its own (rule 80)',
  erp_check: 'new: the app asks for a check of what is kept every night (rule 402)',
  erp_stock_open: 'new: since when stock is not closed (rule 411)',
  erp_accounts_open: 'new: since when accounts are not closed (rule 411)',
  erp_turn: 'the one row that closings take their turn by comes with the version that adds it (#1019)',
};

/** Every row of every table of the app, whatever it is. So a table that nobody thought of is looked at too. */
export const keepRows = async (database: TestDatabase): Promise<Kept> => {
  const kept: Kept = new Map();
  await database.atOnce(async ({ query }) => {
    await query('set transaction isolation level repeatable read, read only');
    for (const { name } of await query<{ name: string }>(`select tablename as name from pg_tables where schemaname = 'public' and tablename like 'erp\\_%' order by 1`)) {
      const rows = await query<{ id: string; row: Record<string, string | null> }>(`select r.id::text as id, (select jsonb_object_agg(key, value) from jsonb_each_text(to_jsonb(r))) as row from "${name}" r`);
      kept.set(name, new Map(rows.map(({ id, row }) => [id, row])));
    }
  });
  return kept;
};

/** What people call a row: by its own number or code, or by that of its document and its line. */
const nameOf = (kept: Kept, table: string, id: string): string => {
  const row = kept.get(table)!.get(id)!;
  const parent = table.slice('erp_'.length).replace(/_(line|tax|check|entry|material|operation|decision)$/, '');
  // The counts alone name their document otherwise.
  const document = row[parent] ?? row.stocktake;
  if (document && `erp_${parent}` !== table && kept.get(`erp_${parent}`)?.has(document)) {
    const position = row.line_number ?? row.operation_number ?? row.position;
    return `${nameOf(kept, `erp_${parent}`, document)}, ${table}${position ? ` ${Number(position)}` : ''}`;
  }
  const own = row.source_document_number ?? row.code ?? Object.entries(row).find(([field, value]) => value && field === `${parent.split('_').at(-1)}_number`)?.[1];
  return `${table} ${own ?? id}`;
};
/** Whether a moment is there and not before the one that was. */
const isLater = (was: string, value: string) => value !== '' && (was === '' || Date.parse(value) >= Date.parse(was));
/** One sentence for each thing that an update has changed and may not. */
export const whatTheUpdateChanged = (before: Kept, after: Kept): string[] => {
  const found: string[] = [];
  for (const [table, rows] of before) {
    const now = after.get(table);
    if (!now) {
      found.push(`The table ${table} is gone`);
      continue;
    }
    for (const [id, row] of rows) {
      const name = nameOf(before, table, id);
      const is = now.get(id);
      if (!is) {
        found.push(`${name} is gone`);
        continue;
      }
      for (const field of new Set([...Object.keys(row), ...Object.keys(is)])) {
        const [was, value] = [row[field] ?? '', is[field] ?? ''];
        if (field in row && !(field in is)) found.push(`${name}: its ${field} is gone, which was ${was || 'empty'}`);
        else if (was !== value && !(was === '' && `${table}.${field}` in MAY_BE_FILLED_IN) && !(`${table}.${field}` in MOVES_ON && isLater(was, value))) found.push(`${name}: its ${field} was ${was || 'empty'} and is ${value || 'empty'}`);
      }
    }
    if (table in MAY_GET_ROWS) continue;
    for (const [id, row] of now) if (!rows.has(id)) found.push(`${table} has a new row: ${JSON.stringify(row)}`);
  }
  for (const [table, rows] of after) if (!before.has(table) && rows.size && !(table in MAY_GET_ROWS)) found.push(`${table}, which is new, has ${rows.size} rows`);
  return found;
};
