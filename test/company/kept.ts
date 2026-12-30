import type { TestDatabase } from '../kit/database';

/** Of each table its rows by their id, and of each row its columns as text. */
export type Kept = Map<string, Map<string, Record<string, string | null>>>;

/** What a company has at CT-28 and an update must not touch: every posted document with its lines, the ledgers, the open items with their entries, the orders and work orders, and the inspections with what was found and decided. */
export const HAS_ROWS = [
  'erp_stock_movement', 'erp_stock_movement_line', 'erp_purchase_receipt', 'erp_purchase_receipt_line', 'erp_delivery', 'erp_delivery_line', 'erp_material_issue', 'erp_material_issue_line', 'erp_production_report',
  'erp_purchase_bill', 'erp_purchase_bill_line', 'erp_purchase_bill_tax', 'erp_customer_payment', 'erp_customer_payment_line', 'erp_cost_entry', 'erp_cost_entry_line',
  'erp_stock_ledger', 'erp_stock_balance', 'erp_value_ledger', 'erp_receivable', 'erp_receivable_entry', 'erp_payable', 'erp_payable_entry',
  'erp_sales_order', 'erp_sales_order_line', 'erp_purchase_order', 'erp_purchase_order_line', 'erp_work_order', 'erp_work_order_material', 'erp_work_order_operation',
  'erp_inspection', 'erp_inspection_check', 'erp_hold', 'erp_hold_decision',
];

/** Fields that this version adds to rows that were there, or is meant to fill in, each with the reason. ⛔ Of these too only an empty value may change. */
const MAY_BE_FILLED_IN: Record<string, string> = {
  'erp_item_cost.orders_counted': 'new: the costing job has looked at what came back from work orders, which 0.3.0 did not (rule 129)',
  'erp_item_cost.returns_counted': 'new: the costing job has let go what went back at what it had come in at, which 0.3.0 did not (rule 77)',
  'erp_item_cost.last_tells_cost': 'new: whether anything told the last known cost, which the first run after the update works out (rule 78)',
  'erp_settings.deliver_after_deposit': 'new: whether goods wait for the deposit of their order, which is no until somebody switches it on (rule 61a)',
  'erp_supplier.payments_on_hold': 'new: whether payments to the supplier are on hold, which is no for every supplier from before (rule 95a)',
  'erp_item.may_be_delivered_above_percent': 'new: by how much a delivery may be above its order, which is 0 on every item from before and not taken from the percentage for receipts (rule 35)',
  'erp_purchase_order_line.asks_request_anew': 'new: whether the next Confirm asks for the whole line as for a new one, which is no on every line from before (rule 46)',
  'erp_work_order.outside_revision': 'new: the costing job counts how often what suppliers do for the order was confirmed with other prices, from 0 on (rule 292)',
  'erp_purchase_order_line.outside_work': 'new: whether the line is for outside work, which the job marks on every line that names an operation (rule 272)',
  'erp_purchase_receipt_line.outside_work': 'new: the same on the lines of receipts, from their order line',
};
/** What an item costs that a work order made: 0.3.0 let it come in without a cost, and this version values it (rules 130 and 131). ⛔ Of no other item. */
const WORKED_OUT_ANEW = ['value', 'last_value', 'last_quantity', 'cost_missing', 'missing_since'];
/** When the costing job last valued an item. It is no part of what was posted, and the job writes it anew whenever it values the item, after a restart too. What the item costs stays the same. */
const MOVES_ON = ['erp_item_cost.valued_through', 'erp_item_cost.looked_at', 'erp_item_cost.updated_at'];
/** When orders with outside work were last written. The costing job takes them when it first works out what the supplier's work cost, so that nobody posts for them meanwhile (rule 291). ⛔ Of no other order. */
const TAKEN_FOR_OUTSIDE_WORK = 'updated_at';
/** Rows on which a job writes a field of the list above are changed then, and only on these *last changed* moves: the platform writes it with every change. ⛔ On no other row of the table. */
const CHANGED_WITH: Record<string, string> = { 'erp_purchase_order_line.updated_at': 'outside_work', 'erp_purchase_receipt_line.updated_at': 'outside_work' };
/** Tables that may get rows by the update alone, each with the reason. */
const MAY_GET_ROWS: Record<string, string> = {
  erp_value_ledger: 'the costing job corrects a value by a row of its own (rule 80)',
  erp_repair: 'new: how far the repair of what 0.3.0 wrote over has come (#768)',
  erp_job_turn: 'new: which server is at the costing job (#925)',
  erp_work_order_cost: 'new: the costing job works out what each work order cost (rule 129)',
  erp_item_made_from: 'new: the costing job keeps which items were made from which (rule 131)',
  erp_production_loss: 'new: the costing job lists what work orders cost and no goods carry (rule 132)',
  erp_outside_cost: 'new: the costing job works out what suppliers\' work on work orders cost (rule 291)',
  erp_goods_without_cost: 'new: the costing job lists which goods are behind *Costs missing* (rule 78)',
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
/** One sentence for each thing that an update has changed and may not. */
export const whatTheUpdateChanged = (before: Kept, after: Kept): string[] => {
  const found: string[] = [];
  const made = new Set([...(before.get('erp_production_report')?.values() ?? [])].map(({ product }) => product));
  const outside = [...(before.get('erp_purchase_order_line')?.values() ?? [])].filter((line) => line.work_order_operation);
  const with_outside_work = new Set(outside.flatMap((line) => [line.purchase_order, before.get('erp_work_order_operation')?.get(line.work_order_operation!)?.work_order]));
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
      const anew = table === 'erp_item_cost' && made.has(row.item);
      const taken = (table === 'erp_work_order' || table === 'erp_purchase_order') && with_outside_work.has(id);
      for (const field of new Set([...Object.keys(row), ...Object.keys(is)])) {
        const [was, value] = [row[field] ?? '', is[field] ?? ''];
        const filled = CHANGED_WITH[`${table}.${field}`];
        if (filled && !row[filled] && is[filled]) continue;
        if (field in row && !(field in is)) found.push(`${name}: its ${field} is gone, which was ${was || 'empty'}`);
        else if (was !== value && !(anew && WORKED_OUT_ANEW.includes(field)) && !(taken && field === TAKEN_FOR_OUTSIDE_WORK) && !(was === '' && `${table}.${field}` in MAY_BE_FILLED_IN) && !MOVES_ON.includes(`${table}.${field}`)) found.push(`${name}: its ${field} was ${was || 'empty'} and is ${value || 'empty'}`);
      }
    }
    if (table in MAY_GET_ROWS) continue;
    for (const [id, row] of now) if (!rows.has(id)) found.push(`${table} has a new row: ${JSON.stringify(row)}`);
  }
  for (const [table, rows] of after) if (!before.has(table) && rows.size && !(table in MAY_GET_ROWS)) found.push(`${table}, which is new, has ${rows.size} rows`);
  return found;
};
