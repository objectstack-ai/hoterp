import type { TestDatabase } from '../kit/database';

// Whether a whole company adds up (*The reconciliation*, docs/company-test/design.md). Each number is worked out from the documents by the rules of
// docs/stages, in whole numbers. ⛔ Nothing of src/ and nothing of test/oracle/ is imported here: a mistake there would then be here too.

/** Every column as text, and nothing as an empty text. */
type Row = Record<string, string>;
type Tables = Record<(typeof TABLES)[number], Row[]>;

const TABLES = [
  'erp_item', 'erp_warehouse', 'erp_batch', 'erp_customer', 'erp_supplier', 'erp_tax_rate',
  'erp_stock_ledger', 'erp_stock_balance', 'erp_inspection', 'erp_hold', 'erp_hold_decision',
  'erp_stock_movement', 'erp_stock_movement_line', 'erp_stock_count', 'erp_stock_count_line',
  'erp_sales_order', 'erp_sales_order_line', 'erp_delivery', 'erp_delivery_line', 'erp_purchase_order', 'erp_purchase_order_line', 'erp_purchase_receipt', 'erp_purchase_receipt_line',
  'erp_work_order', 'erp_work_order_material', 'erp_work_order_operation', 'erp_material_issue', 'erp_material_issue_line', 'erp_production_report',
  'erp_sales_bill', 'erp_sales_bill_line', 'erp_sales_bill_tax', 'erp_purchase_bill', 'erp_purchase_bill_line', 'erp_purchase_bill_tax',
  'erp_customer_payment', 'erp_customer_payment_line', 'erp_supplier_payment', 'erp_supplier_payment_line', 'erp_receivable', 'erp_receivable_entry', 'erp_payable', 'erp_payable_entry',
  'erp_value_ledger', 'erp_item_cost', 'erp_work_order_cost', 'erp_production_loss', 'erp_cost_entry', 'erp_cost_entry_line', 'erp_stock_closing', 'erp_accounts_closing',
  'erp_accounting_export', 'erp_export_file', 'erp_export_row', 'erp_export_match', 'sys_setting', 'sys_audit_log',
] as const;
/** Of the platform's log of changes only what `atMoment` asks for. */
const ONLY: Partial<Record<(typeof TABLES)[number], string>> = {
  sys_audit_log: `where action in ('update', 'delete') and object_name in ('erp_work_order', 'erp_work_order_material', 'erp_work_order_operation')`,
};

// Numbers: a decimal is a whole number of its twentieth decimals.

const DECIMALS = 20;
const ONE = 10n ** BigInt(DECIMALS);
const HUNDRED = 100n * ONE;
const number = (text: string) => {
  if (!text) return 0n;
  const [, minus, whole, part = ''] = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text) ?? [];
  if (!whole || /[1-9]/.test(part.slice(DECIMALS))) throw new Error(`${text} is not a number with at most ${DECIMALS} decimals`);
  const value = BigInt(whole + part.slice(0, DECIMALS).padEnd(DECIMALS, '0'));
  return minus ? -value : value;
};
const shown = (value: bigint) => {
  const digits = String(absolute(value)).padStart(DECIMALS + 1, '0');
  const part = digits.slice(-DECIMALS).replace(/0+$/, '');
  return `${value < 0n ? '-' : ''}${digits.slice(0, -DECIMALS)}${part && `.${part}`}`;
};
const absolute = (value: bigint) => (value < 0n ? -value : value);
const least = (...values: bigint[]) => values.reduce((a, b) => (b < a ? b : a));
const most = (...values: bigint[]) => values.reduce((a, b) => (b > a ? b : a));
const smallest = (decimals: number) => ONE / 10n ** BigInt(decimals);
/** `top` ÷ `bottom`, rounded half away from zero. */
const rounded = (top: bigint, bottom: bigint, decimals: number) => {
  const [step, minus] = [absolute(bottom) * smallest(decimals), top < 0n !== bottom < 0n];
  const value = ((absolute(top) * 2n + step) / (step * 2n)) * smallest(decimals);
  return minus ? -value : value;
};
const raised = (top: bigint, bottom: bigint, decimals: number) => {
  const step = bottom * smallest(decimals);
  return ((top + step - 1n) / step) * smallest(decimals);
};
/** *Sharing an amount*, docs/stages/03/design.md. */
const shared = (amount: bigint, parts: bigint[], decimals: number) => {
  let [left, over] = [amount, parts.reduce((a, b) => a + b, 0n)];
  return parts.map((part) => {
    const own = part && over ? rounded(left * part, over, decimals) : 0n;
    [left, over] = [left - own, over - part];
    return own;
  });
};
const sum = <T>(rows: T[], value: (row: T) => bigint) => rows.reduce((all, row) => all + value(row), 0n);

const grouped = <T>(rows: T[], key: (row: T) => string) => {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const group = groups.get(key(row));
    if (group) group.push(row);
    else groups.set(key(row), [row]);
  }
  return { of: (name: string) => groups.get(name) ?? [], entries: () => [...groups] };
};
const inOrder = <T>(rows: T[], ...keys: ((row: T) => string | bigint)[]) => [...rows].sort((a, b) => {
  for (const key of keys) if (key(a) !== key(b)) return key(a) < key(b) ? -1 : 1;
  return 0;
});
const yes = (text: string) => text === 'true';

/** The tables as they are at one moment, although the server goes on writing. */
const read = async (database: TestDatabase) => {
  const tables = {} as Tables;
  await database.atOnce(async ({ query }) => {
    await query('set transaction isolation level repeatable read, read only');
    await query(`set local time zone 'UTC'`);
    const columns = grouped(await query<Row>(`select table_name, column_name from information_schema.columns where table_schema = 'public' and column_name <> '__search'`), (one) => one.table_name);
    for (const table of TABLES) tables[table] = await query<Row>(`select ${columns.of(table).map((one) => `coalesce("${one.column_name}"::text, '') as "${one.column_name}"`)} from ${table} ${ONLY[table] ?? ''}`);
  });
  return tables;
};

/** What all checks ask for. */
const company = (tables: Tables) => {
  const named = (rows: Row[], field: string) => {
    const names = new Map(rows.map((row) => [row.id, row[field]]));
    return (id: string) => names.get(id) ?? `(${id || 'none'})`;
  };
  const byId = (rows: Row[]) => {
    const all = new Map(rows.map((row) => [row.id, row]));
    return (id: string): Row | undefined => all.get(id);
  };
  const setting = (key: string) => {
    const chosen = tables.sys_setting.find((one) => one.namespace === 'localization' && one.key === key && one.value)?.value;
    return chosen ? String(JSON.parse(chosen) ?? '') : '';
  };
  /** Rule 93. It is chosen before anything has a price. */
  const currency = setting('currency');
  if (!currency && (tables.erp_value_ledger.length || tables.erp_sales_bill.length || tables.erp_purchase_bill.length)) throw new Error('The settings name no company currency');
  const decimalsOf = (code: string) => new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits ?? 2;
  const item = named(tables.erp_item, 'code');
  const batch = named(tables.erp_batch, 'batch_number');
  /** The lines of the documents that count: posted, and not reversed since (rule 18). */
  const inForce = (documents: Row[], lines: Row[], parent: string): Row[] => {
    const posted = byId(documents.filter((one) => one.status === 'posted'));
    return lines.flatMap((line) => {
      const document = posted(line[parent]);
      return document ? [{ ...line, document_kind: document.kind }] : [];
    });
  };
  /** The day of a moment in the time zone of rule 12. ⛔ Not that of a server which has its own in OS_LOCALIZATION_TIMEZONE: nothing in the database says so. */
  const days = new Intl.DateTimeFormat('en-CA', { timeZone: setting('timezone') || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' });
  const dayOf = (moment: string) => days.format(new Date(`${moment.replace(' ', 'T')}:00`));
  return {
    tables, byId, currency, decimalsOf, inForce, item, dayOf,
    warehouse: named(tables.erp_warehouse, 'code'),
    ofBatch: (id: string) => (id ? ` of batch ${batch(id)}` : ''),
    itemDecimals: named(tables.erp_item, 'decimals'),
  };
};
type Company = ReturnType<typeof company>;
/** The checks say what they find by this. */
type Say = (sentence: string) => void;

// 1. Stock

const stock = ({ tables, item, warehouse, ofBatch }: Company, say: Say) => {
  const place = (row: Row) => [row.item, row.warehouse, row.batch].join('|');
  const ledger = grouped(tables.erp_stock_ledger, place);
  const balances = grouped(tables.erp_stock_balance, place);
  const inspections = grouped(tables.erp_inspection.filter((one) => ['open', 'in_progress'].includes(one.status) && one.warehouse), place);
  const holds = grouped(tables.erp_hold.filter((one) => one.status === 'open' && one.warehouse), place);
  for (const key of new Set([ledger, balances, inspections, holds].flatMap((one) => one.entries().map(([name]) => name)))) {
    const [ofItem, inWarehouse, batch] = key.split('|');
    const where = `${item(ofItem)}${ofBatch(batch)} in ${warehouse(inWarehouse)}`;
    if (balances.of(key).length > 1) say(`${where} has ${balances.of(key).length} balances`);
    const balance = (field: string) => sum(balances.of(key), (one) => number(one[field]));
    for (const [field, words, worked, from] of [
      ['on_hand', 'on hand', sum(ledger.of(key), (one) => number(one.quantity)), 'its ledger rows add up to'],
      ['waiting', 'waiting', sum(inspections.of(key), (one) => number(one.quantity)), 'its open inspections have'],
      ['held', 'held', sum(holds.of(key), (one) => number(one.left_quantity)), 'its open holds have left'],
    ] as const) if (balance(field) !== worked) say(`${where}: ${shown(balance(field))} ${words}, and ${from} ${shown(worked)}`);
    // Rule 204.
    if (balance('on_hand') < balance('waiting') + balance('held')) say(`${where}: ${shown(balance('on_hand'))} on hand, and ${shown(balance('waiting') + balance('held'))} wait or are held`);
    // Rules 6 and 14: at the end of each day.
    let onDay = 0n;
    for (const [day, rows] of grouped(inOrder(ledger.of(key), (one) => one.ledger_date), (one) => one.ledger_date).entries()) {
      onDay += sum(rows, (one) => number(one.quantity));
      if (onDay < 0n) {
        say(`${where}: ${shown(onDay)} at the end of ${day}`);
        break;
      }
    }
  }
  // Rule 213: what is left of a hold, of goods and of pieces. A cancelled one has nothing left (rule 216).
  const decisions = grouped(tables.erp_hold_decision.filter((one) => !yes(one.taken_back)), (one) => one.hold);
  for (const hold of tables.erp_hold) {
    const left = hold.status === 'cancelled' ? 0n : number(hold.quantity) - sum(decisions.of(hold.id), (one) => number(one.quantity));
    if (number(hold.left_quantity) !== left) say(`${hold.hold_number}: ${shown(number(hold.left_quantity))} left, and its decisions leave ${shown(left)}`);
  }
};

// 1b. The rows of the ledger, worked out from the documents

/** A row that the ledger should have, `takesBack` the one that it reverses. */
interface Movement {
  object: string; record: string; line: string; document: string; line_number: string; date: string;
  item: string; warehouse: string; batch: string; quantity: bigint; reason: string; takesBack?: Movement;
}

/** How the lines of a document move its goods: the sign, the warehouse and the reason (rules 9, 33, 39 and 110). A report has no lines, and a count is worked out by itself. */
const MOVES: Record<string, (document: Row) => [sign: bigint, warehouse: string, reason: string][]> = {
  erp_stock_movement: ({ movement_type, from_warehouse, to_warehouse, reason }) => {
    if (movement_type === 'transfer') return [[-1n, from_warehouse, 'transfer'], [1n, to_warehouse, 'transfer']];
    return movement_type === 'receipt' ? [[1n, to_warehouse, reason]] : [[-1n, from_warehouse, reason]];
  },
  erp_purchase_receipt: ({ kind, warehouse }) => [kind === 'return' ? [-1n, warehouse, 'returned_to_supplier'] : [1n, warehouse, 'purchase']],
  erp_delivery: ({ kind, warehouse }) => [kind === 'return' ? [1n, warehouse, 'returned_by_customer'] : [-1n, warehouse, 'sale']],
  erp_material_issue: ({ kind, warehouse }) => [kind === 'return' ? [1n, warehouse, 'brought_back'] : [-1n, warehouse, 'used_in_making']],
};

/**
 * A work order, its materials or its operations as they were at a moment, by the platform's log of changes. What a report takes and brings follows from what its order said when it was posted, and since then the
 * order may have been reopened, changed and released again.
 */
const atMoment = ({ tables }: Company) => {
  const log = grouped(tables.sys_audit_log, (one) => `${one.object_name}|${one.record_id}`);
  const before = (change: Row): Row => Object.fromEntries(Object.entries(JSON.parse(change.old_value || '{}')).map(([field, value]) => [field, value === null ? '' : String(value)]));
  return (table: 'erp_work_order' | 'erp_work_order_material' | 'erp_work_order_operation') => {
    const deleted = tables.sys_audit_log.filter((one) => one.object_name === table && one.action === 'delete').map((one): Row => {
      const row = before(one);
      return { ...row, created_at: row.created_at.replace('T', ' ').replace('Z', '+00'), deleted_at: one.created_at };
    });
    const ofOrder = grouped([...tables[table], ...deleted], (one) => one.work_order ?? one.id);
    return (order: string, moment: string) => ofOrder.of(order).filter((one) => one.created_at <= moment && !(one.deleted_at <= moment)).map((one) =>
      inOrder(log.of(`${table}|${one.id}`).filter((change) => change.action === 'update' && change.created_at > moment), (change) => change.created_at).reduceRight((row, change) => ({ ...row, ...before(change) }), one));
  };
};

/** The rows that every posted document but a count asks for, a reversal the opposite of each row of its original (rules 18, 40 and 120). */
const movements = (company: Company): Movement[] => {
  const { tables, byId, itemDecimals, dayOf } = company;
  const kindOf = new Map(tables.erp_item.map((one) => [one.id, one.kind]));
  const ledger = grouped(tables.erp_stock_ledger, (one) => `${one.source_record}|${one.source_line}`);
  const all: Movement[] = [];
  const opposite = (rows: Movement[], reversal: Row, numbered: string, date: string, lineOf: (row: Movement) => string) =>
    rows.map((row): Movement => ({ ...row, record: reversal.id, document: reversal[numbered], date: reversal[date], line: lineOf(row), quantity: -row.quantity, takesBack: row }));

  for (const [object, numbered, date, lineTables] of DOCUMENTS) {
    if (!MOVES[object]) continue;
    const [[lineTable, parent]] = Object.entries(lineTables);
    const linesOf = grouped(tables[lineTable as keyof Tables], (one) => one[parent]);
    const reversals = byId(tables[object].filter((one) => one.status === 'reversal').map((one) => ({ ...one, id: one.reverses, own: one.id })));
    for (const document of tables[object].filter((one) => ['posted', 'reversed'].includes(one.status))) {
      // A service, outside work too, moves nothing (rules 33 and 276).
      const rows = linesOf.of(document.id).filter((one) => kindOf.get(one.item) !== 'service').flatMap((line) => {
        const quantity = rounded(number(line.quantity) * (number(line.base_units_per_unit) || ONE), ONE, Number(itemDecimals(line.item)));
        return MOVES[object](document).map(([sign, warehouse, reason]): Movement => ({
          object, record: document.id, line: line.id, document: document[numbered], line_number: line.line_number, date: document[date], item: line.item, warehouse, batch: line.batch, quantity: sign * quantity, reason,
        }));
      });
      all.push(...rows);
      const reversal = reversals(document.id);
      if (reversal) all.push(...opposite(rows, { ...reversal, id: reversal.own }, numbered, date, (row) => linesOf.of(reversal.own).find((one) => one.line_number === row.line_number)?.id ?? ''));
    }
  }

  // Reports, those of outside work too: what they take (rule 116) and what they bring (rules 117, 211 and 276).
  const as = atMoment(company);
  const [orderAt, materialsAt, operationsAt] = [as('erp_work_order'), as('erp_work_order_material'), as('erp_work_order_operation')];
  const [receiptLine, receipt] = [byId(tables.erp_purchase_receipt_line), byId(tables.erp_purchase_receipt)];
  const inspections = grouped(tables.erp_inspection, (one) => one.source_record);
  const holds = grouped(tables.erp_hold, (one) => one.source_record);
  const decisions = grouped(tables.erp_hold_decision.filter((one) => ['good_after_all', 'use_as_is'].includes(one.decision)), (one) => one.hold);
  for (const [order, reports] of grouped(inOrder(tables.erp_production_report.filter(wasPosted), (one) => one.posted_at, (one) => one.report_number), (one) => one.work_order).entries()) {
    const [processed, taken, ofReport] = [new Map<string, bigint>(), new Map<string, bigint>(), new Map<string, Movement[]>()];
    const add = (to: Map<string, bigint>, key: string, quantity: bigint) => to.set(key, (to.get(key) ?? 0n) + quantity).get(key)!;
    for (const report of reports) {
      const back = report.status === 'reversal';
      const pieces = number(report.good_quantity) + number(report.scrapped_quantity);
      const until = add(processed, report.operation, back ? -pieces : pieces);
      if (back) {
        const rows = opposite(ofReport.get(report.reverses) ?? [], report, 'report_number', 'report_date', (row) => (row.reason === 'made' ? report.id : row.line));
        for (const row of rows) if (row.reason !== 'made') add(taken, row.line, -row.quantity);
        all.push(...rows);
        continue;
      }
      const rows: Movement[] = [];
      const at = { object: 'erp_production_report', record: report.id, document: report.report_number };
      const steps = inOrder(operationsAt(order, report.posted_at), (one) => number(one.operation_number));
      const [first, last] = [steps.find((one) => yes(one.reported)), steps.at(-1)];
      const toMake = number(orderAt(order, report.posted_at)[0].to_make_quantity);
      for (const material of materialsAt(order, report.posted_at)) {
        if (material.how_taken !== 'when_reported' || (material.operation || first?.id) !== report.operation) continue;
        let quantity = most(raised(number(material.required_quantity) * until, toMake, Number(itemDecimals(material.item))) - (taken.get(material.id) ?? 0n), 0n);
        // With *Report anyway*, and without pieces, it takes what was there and the order owes the rest. Nothing keeps what others had reserved then, so here less is taken as it is.
        if (yes(report.report_anyway) || yes(receiptLine(report.receipt_line)?.report_anyway ?? '') || !pieces) quantity = least(quantity, most(-sum(ledger.of(`${report.id}|${material.id}`), (one) => number(one.quantity)), 0n));
        add(taken, material.id, quantity);
        rows.push({ ...at, line: material.id, line_number: material.line_number, date: report.report_date, item: material.item, warehouse: material.warehouse, batch: '', quantity: -quantity, reason: 'used_in_making' });
      }
      if (last?.id === report.operation) {
        const comesIn = (quantity: string, date: string, moment: string) => rows.push({
          ...at, line: report.id, line_number: '0', date, item: report.product, batch: report.batch, quantity: number(quantity), reason: 'made',
          warehouse: report.receipt_line ? receipt(receiptLine(report.receipt_line)?.purchase_receipt ?? '')?.warehouse ?? '' : orderAt(order, moment)[0].product_warehouse,
        });
        const looked = inspections.of(report.id);
        if (!looked.length) comesIn(report.good_quantity, report.report_date, report.posted_at);
        for (const one of looked) if (one.status === 'done') comesIn(one.accepted_quantity, dayOf(one.finished_at), one.finished_at);
        for (const one of holds.of(report.id).flatMap((hold) => decisions.of(hold.id))) comesIn(one.quantity, one.decided_on, one.created_at);
      }
      const moving = rows.filter((one) => one.quantity);
      ofReport.set(report.id, moving);
      all.push(...moving);
    }
  }
  return all;
};

/** Each posted line that moves goods has its rows in the ledger, and the ledger has no others. */
const ledgerRows = (company: Company, say: Say) => {
  const { tables, item, warehouse, ofBatch, dayOf } = company;
  const batch = (id: string) => ofBatch(id).replace(' of batch ', '') || 'none';
  const same = (text: string) => text;
  const FIELDS: [words: string, of: (row: Movement) => string | bigint, stored: (row: Row) => string | bigint, name: (value: any) => string][] = [
    ['quantity', (one) => one.quantity, (row) => number(row.quantity), shown], ['warehouse', (one) => one.warehouse, (row) => row.warehouse, warehouse], ['batch', (one) => one.batch, (row) => row.batch, batch],
    ['item', (one) => one.item, (row) => row.item, item], ['date', (one) => one.date, (row) => row.ledger_date, same], ['reason', (one) => one.reason, (row) => row.reason, same],
    ['document', (one) => one.document, (row) => row.source_document_number, same], ['line', (one) => number(one.line_number), (row) => number(row.source_line_number), shown],
  ];
  const nameOf = (document: string, line: string, ofItem: string) => `${document}${number(line) ? ` line ${shown(number(line))}` : ''}, ${item(ofItem)}`;
  const others = grouped(tables.erp_stock_ledger, (one) => `${one.source_object}|${one.source_record}|${one.source_line}`);
  const found = new Map<Movement, Row>();
  const compare = (movements: Movement[]) => {
    for (const [key, wanted] of grouped(movements, (one) => `${one.object}|${one.record}|${one.line}`).entries()) {
      const rows = others.of(key);
      const wrong = (one: Movement, row: Row) => FIELDS.filter(([, of, stored]) => of(one) !== stored(row));
      /** Its original stands before it here. One whose original has no row in the ledger can name none. */
      const namesAnother = ({ takesBack }: Movement, { reverses }: Row) => (takesBack ? found.has(takesBack) && reverses !== found.get(takesBack)!.id : !!reverses);
      // A line can have several rows. Each finds the one that differs least, those that differ in nothing first.
      const pairs = inOrder(wanted.flatMap((one) => rows.map((row) => ({ one, row, wrong: wrong(one, row), another: namesAnother(one, row) }))), ({ wrong, another }) => BigInt(wrong.length + Number(another)));
      for (const pair of pairs) {
        if (found.has(pair.one) || !rows.includes(pair.row)) continue;
        found.set(pair.one, pair.row);
        rows.splice(rows.indexOf(pair.row), 1);
        const line = nameOf(pair.one.document, pair.one.line_number, pair.one.item);
        if (pair.another) say(`${line}: its ledger row ${pair.one.takesBack ? 'does not name the row that it takes back' : 'names a row that it takes back, and its document takes nothing back'}`);
        for (const [words, of, stored, name] of pair.wrong) {
          say(`${line}: ${name(stored(pair.row))} is the ${words} of its ledger row, and its document gives ${name(of(pair.one))}`);
        }
      }
      for (const one of wanted) if (!found.has(one)) say(`${nameOf(one.document, one.line_number, one.item)}: its document moves ${shown(one.quantity)} in ${warehouse(one.warehouse)}, and the ledger has no row for that`);
    }
  };
  const moved = movements(company);
  compare(moved);

  // Rules 20, 21 and 23: what was counted less what the system held at that moment, on the day of counting. That is worked out from the rows above, so that one mistake there is not found here too.
  const posted = [
    ...moved.flatMap((one) => (found.has(one) ? [{ ...one, posted_at: found.get(one)!.posted_at }] : [])),
    ...tables.erp_stock_ledger.filter((one) => one.source_object === 'erp_stock_count').map((one) => ({ ...one, quantity: number(one.quantity), posted_at: one.posted_at })),
  ] as { item: string; warehouse: string; batch: string; quantity: bigint; posted_at: string }[];
  const inPlace = grouped(posted, (one) => [one.item, one.warehouse, one.batch].join('|'));
  const lines = grouped(tables.erp_stock_count_line.filter((one) => one.counted_quantity), (one) => one.stocktake);
  compare(tables.erp_stock_count.filter((one) => one.status === 'posted').flatMap((count) => lines.of(count.id).flatMap((line): Movement[] => {
    const moment = count.counted_at || line.counted_on;
    const held = sum(inPlace.of([line.item, count.warehouse, line.batch].join('|')).filter((one) => one.posted_at <= moment), (one) => one.quantity);
    const difference = number(line.counted_quantity) - held;
    return difference ? [{
      object: 'erp_stock_count', record: count.id, line: line.id, document: count.count_number, line_number: line.line_number, date: dayOf(moment),
      item: line.item, warehouse: count.warehouse, batch: line.batch, quantity: difference, reason: 'count',
    }] : [];
  })));

  for (const [, rows] of others.entries()) for (const row of rows) {
    say(`${nameOf(row.source_document_number, row.source_line_number, row.item)}: the ledger has ${shown(number(row.quantity))}${ofBatch(row.batch)} in ${warehouse(row.warehouse)} on ${row.ledger_date}, and no posted line moves that`);
  }
};

// 2. Orders

const orders = (company: Company, say: Say) => {
  const { tables, inForce, item, byId } = company;
  // Pieces of outside work that somebody decided to scrap, by the receipt line that brought them (rule 213). Those are not delivered where scrapped pieces are not paid.
  const scrappedLater = grouped(scrappedPieces(company).map(({ report, quantity }) => ({ line: report.receipt_line, quantity })), (one) => one.line);
  const both = [
    {
      billed: 'sales' as const, number: 'sales_order', documents: tables.erp_delivery, moved: tables.erp_delivery_line, parent: 'delivery', moves: 'delivered',
      orderOf: byId(tables.erp_sales_order), lines: tables.erp_sales_order_line, reason: 'sale', party: 'customer',
    },
    {
      billed: 'purchase' as const, number: 'purchase_order', documents: tables.erp_purchase_receipt, moved: tables.erp_purchase_receipt_line, parent: 'purchase_receipt', moves: 'brought',
      orderOf: byId(tables.erp_purchase_order), lines: tables.erp_purchase_order_line, reason: 'purchase', party: 'supplier',
    },
  ];
  const movement = byId(tables.erp_stock_movement);
  for (const side of both) {
    const moved = grouped(inForce(side.documents, side.moved, side.parent), (one) => one.order_line);
    // What each goods line was billed, and what was credited of it with a quantity (rules 56, 57 and 60). A credit names the line of the bill.
    const [bills, billLines] = [tables[`erp_${side.billed}_bill`], tables[`erp_${side.billed}_bill_line`]];
    const billLine = byId(billLines);
    const billed = grouped(inForce(bills, billLines, `${side.billed}_bill`).flatMap((line) => {
      const [credit, on] = [line.document_kind === 'credit', line.document_kind === 'credit' ? billLine(line.credited_line) : line];
      const goods = on && (on.order_line || on.movement_line);
      return !goods || (credit && yes(line.price_only)) ? [] : [{ goods, quantity: credit ? -number(line.base_quantity) : number(line.base_quantity) }];
    }), (one) => one.goods);
    const compare = (line: Row, name: string, worked: Record<string, [bigint, string]>) => {
      for (const [field, [value, words]] of Object.entries(worked)) {
        if (number(line[field]) !== value) say(`${name}: ${shown(number(line[field]))} ${field.replace('_quantity', '').replaceAll('_', ' ')}, and ${words} ${shown(value)}`);
      }
    };
    for (const line of side.lines) {
      const of = side.orderOf(line[side.number]);
      const name = `${of?.order_number} line ${shown(number(line.line_number))}, ${item(line.item)}`;
      const documents = moved.of(line.id);
      const delivered = sum(documents.filter((one) => one.document_kind !== 'return'), (one) =>
        number(one.base_quantity) + (yes(line.scrapped_is_paid) ? number(one.scrapped_quantity) : -sum(scrappedLater.of(one.id), ({ quantity }) => quantity)));
      const returns = documents.filter((one) => one.document_kind === 'return');
      const returned = sum(returns, (one) => number(one.base_quantity));
      const replaced = sum(returns.filter((one) => yes(one.replacement_wanted)), (one) => number(one.base_quantity));
      const [ordered, inBills] = [number(line.ordered_quantity), sum(billed.of(line.id), (one) => one.quantity)];
      // A reopened order keeps its quantities (rule 30). One that is closed or cancelled has nothing open (rule 32), and neither has a line that was never confirmed.
      const open = of && ['draft', 'confirmed'].includes(of.status) && yes(line.confirmed) ? most(ordered - delivered + replaced, 0n) : 0n;
      compare(line, name, {
        delivered_quantity: [delivered, `its documents ${side.moves}`], returned_quantity: [returned, 'its returns took'], to_replace_quantity: [replaced, 'its returns ask for'],
        open_quantity: [open, 'what was ordered and moved leaves'], billed_quantity: [inBills, 'its bills and credits come to'], to_bill_quantity: [most(delivered - returned - inBills, 0n), 'what was moved and billed leaves'],
        ...(side.billed === 'purchase' && { not_here_quantity: [most(inBills - delivered + returned, 0n), 'what was billed and received leaves'] as [bigint, string] }),
      });
      if (side.billed === 'sales' && inBills > delivered) say(`${name}: ${shown(inBills)} are billed, and only ${shown(delivered)} were delivered`);
    }
    // Goods bought and sold without an order. A movement that was reversed brought nothing, and one that names nobody is never to bill.
    for (const line of tables.erp_stock_movement_line) {
      const document = movement(line.stock_movement);
      if (!document || document.reason !== side.reason || !['posted', 'reversed'].includes(document.status)) continue;
      const [net, inBills] = [document.status === 'posted' ? number(line.base_quantity) : 0n, sum(billed.of(line.id), (one) => one.quantity)];
      const name = `${document.movement_number} line ${shown(number(line.line_number))}, ${item(line.item)}`;
      compare(line, name, {
        billed_quantity: [inBills, 'its bills and credits come to'], to_bill_quantity: [document[side.party] ? most(net - inBills, 0n) : 0n, 'what was moved and billed leaves'],
        ...(side.billed === 'purchase' && { not_here_quantity: [most(inBills - net, 0n), 'what was billed and received leaves'] as [bigint, string] }),
      });
      if (side.billed === 'sales' && inBills > net) say(`${name}: ${shown(inBills)} are billed, and only ${shown(net)} were delivered`);
    }
  }
};

/** Pieces that a decision scrapped and nobody took back, of reports that are not reversed: a reversed one has taken them back with everything else (rule 211). */
const scrappedPieces = ({ tables, byId }: Company) => {
  const [hold, report] = [byId(tables.erp_hold.filter((one) => one.kind === 'pieces')), byId(tables.erp_production_report.filter((one) => one.status === 'posted'))];
  return tables.erp_hold_decision.filter((one) => one.decision === 'scrap' && !yes(one.taken_back)).flatMap((one) => {
    const from = report(hold(one.hold)?.source_record ?? '');
    return from ? [{ report: from, quantity: number(one.quantity) }] : [];
  });
};

// 3. Reservations. Nothing stores what is reserved of an item altogether: whoever needs it adds up the lines and materials, so there is no sum to compare here.

const reservations = (company: Company, say: Say) => {
  const { tables, item, byId } = company;
  const [order, workOrder] = [byId(tables.erp_sales_order), byId(tables.erp_work_order)];
  const within = (name: string, reserved: bigint, limit: bigint, words: string) => {
    if (reserved < 0n || reserved > limit) say(`${name}: ${shown(reserved)} reserved, and ${shown(limit)} ${words}`);
  };
  for (const line of tables.erp_sales_order_line) {
    within(`${order(line.sales_order)?.order_number} line ${shown(number(line.line_number))}, ${item(line.item)}`, number(line.reserved_quantity), number(line.open_quantity), 'open');
  }
  for (const material of tables.erp_work_order_material) {
    within(`${workOrder(material.work_order)?.order_number} material ${shown(number(material.line_number))}, ${item(material.item)}`, number(material.reserved_quantity), number(material.still_needed_quantity), 'still needed');
  }
};

// 4. Work orders, and 5. outside work

const workOrders = (company: Company, say: Say) => {
  const { tables, item, inForce, itemDecimals, byId } = company;
  const issued = grouped(inForce(tables.erp_material_issue, tables.erp_material_issue_line, 'material_issue'), (one) => one.material);
  const reportOf = byId(tables.erp_production_report);
  const reports = tables.erp_production_report.filter((one) => one.status === 'posted');
  const ofReports = tables.erp_stock_ledger.filter((one) => one.source_object === 'erp_production_report');
  const taken = grouped(ofReports.filter((one) => one.reason === 'used_in_making'), (one) => one.source_line);
  const made = grouped(ofReports.filter((one) => one.reason === 'made'), (one) => reportOf(one.source_record)?.work_order ?? '');
  const decided = grouped(scrappedPieces(company), (one) => one.report.operation);
  const reported = grouped(reports, (one) => one.operation);
  const inspections = grouped(tables.erp_inspection.filter((one) => ['open', 'in_progress'].includes(one.status) && !one.warehouse), (one) => one.operation);
  const holds = grouped(tables.erp_hold.filter((one) => one.status === 'open' && one.kind === 'pieces'), (one) => one.operation);
  const sentAndBack = grouped(tables.erp_material_issue.filter((one) => one.status === 'posted' && number(one.pieces_quantity)), (one) => one.work_order_operation);
  const ordered = grouped(tables.erp_purchase_order_line.filter((one) => one.work_order_operation), (one) => one.work_order_operation);
  const [materials, operations] = [grouped(tables.erp_work_order_material, (one) => one.work_order), grouped(tables.erp_work_order_operation, (one) => one.work_order)];
  const processedBy = (row: Row) => number(row.good_quantity) + number(row.scrapped_quantity);

  for (const order of tables.erp_work_order) {
    const steps = inOrder(operations.of(order.id), (one) => number(one.operation_number));
    const passes = steps.filter((one) => yes(one.reported));
    /** Good and scrapped of an operation: a decision that scrapped a piece moved it from the one to the other (rule 213). */
    const worked = new Map(steps.map((one) => {
      const [own, lost] = [reported.of(one.id), sum(decided.of(one.id), (decision) => decision.quantity)];
      return [one.id, { good: sum(own, (report) => number(report.good_quantity)) - lost, scrapped: sum(own, (report) => number(report.scrapped_quantity)) + lost }];
    }));
    const [released, toMake] = [order.status === 'released', number(order.to_make_quantity)];
    for (const material of materials.of(order.id)) {
      const name = `${order.order_number} material ${shown(number(material.line_number))}, ${item(material.item)}`;
      const of = (kind: string) => sum(issued.of(material.id).filter((one) => one.document_kind === kind), (one) => number(one.base_quantity));
      const [out, back, byReports] = [of('issue'), of('return'), -sum(taken.of(material.id), (one) => number(one.quantity))];
      const compare = (field: string, worked: bigint, words: string) => {
        if (number(material[field]) !== worked) say(`${name}: ${shown(number(material[field]))} ${field.replace('_quantity', '').replaceAll('_', ' ')}, and ${words} ${shown(worked)}`);
      };
      compare('issued_quantity', out, 'its issues handed out');
      compare('returned_quantity', back, 'its returns brought back');
      compare('taken_quantity', byReports, 'reports took');
      compare('used_quantity', out + byReports - back, 'issues, returns and reports leave');
      // *Still needed*, docs/stages/04/design.md: what was scrapped at its operation or a later one is made again. While an order is being changed the numbers stay as they were.
      if (!released) {
        if (['finished', 'cancelled'].includes(order.status)) compare('still_needed_quantity', 0n, 'an order that is over needs');
        continue;
      }
      const from = steps.find((one) => one.id === material.operation) ?? passes[0];
      const again = sum(passes.filter((one) => number(one.operation_number) >= number(from.operation_number)), (one) => worked.get(one.id)!.scrapped);
      const needed = raised(number(material.required_quantity) * (toMake + again), toMake, Number(itemDecimals(material.item)));
      compare('still_needed_quantity', most(needed - (material.how_taken === 'when_reported' ? byReports : out - back), 0n), 'what is made and used leaves');
    }

    let [before, passedOn] = [undefined as Row | undefined, 0n];
    for (const step of steps) {
      const name = `${order.order_number} operation ${shown(number(step.operation_number))}, ${step.name}`;
      const compare = (field: string, worked: bigint, words: string) => {
        if (number(step[field]) !== worked) say(`${name}: ${shown(number(step[field]))} ${field.replace('_quantity', '').replaceAll('_', ' ')}, and ${words} ${shown(worked)}`);
      };
      const { good, scrapped } = worked.get(step.id)!;
      const [toInspect, held] = [sum(inspections.of(step.id), (one) => number(one.quantity)), sum(holds.of(step.id), (one) => number(one.left_quantity))];
      compare('good_quantity', good, 'its reports and decisions come to');
      compare('scrapped_quantity', scrapped, 'its reports and decisions come to');
      compare('to_inspect_quantity', toInspect, 'its open inspections have');
      compare('held_quantity', held, 'its open holds have left');
      if (yes(step.reported)) {
        // Rule 115. Operations that were changed since are compared again by the next Release.
        if (before && good + scrapped > passedOn && ['released', 'finished'].includes(order.status) && !yes(order.changed_since_release)) {
          say(`${name}: ${shown(good + scrapped)} were good or scrapped, and only ${shown(passedOn)} were passed on by operation ${shown(number(before.operation_number))}`);
        }
        [before, passedOn] = [step, good - toInspect - held];
      }
      // 5. *On order* is written also where the work is done in the house by now (rule 278).
      compare('on_order_quantity', sum(ordered.of(step.id), (one) => number(one.open_quantity)), 'its purchase order lines have open');
      if (!step.service) continue;
      // Rule 274: what must have gone without an issue is the most by which more was processed than was sent.
      let [sent, processed, without] = [0n, 0n, 0n];
      for (const document of inOrder([...sentAndBack.of(step.id), ...reported.of(step.id)], (one) => one.posted_at, (one) => one.id)) {
        if (document.report_number) processed += processedBy(document);
        else sent += document.kind === 'return' ? -number(document.pieces_quantity) : number(document.pieces_quantity);
        without = most(without, processed - sent);
      }
      compare('sent_quantity', sent + without, 'its issues, returns and receipts come to');
      compare('at_supplier_quantity', sent + without - processed, 'what was sent and came back leaves');
    }
    const inStock = sum(made.of(order.id), (one) => number(one.quantity));
    if (number(order.made_quantity) !== inStock) say(`${order.order_number}: ${shown(number(order.made_quantity))} made, and ${shown(inStock)} came into stock`);
    if (before && passedOn !== inStock) say(`${order.order_number}: its last operation passed on ${shown(passedOn)}, and ${shown(inStock)} came into stock`);
  }
};

// 6. Money

/** The two sides: what customers owe, and what is owed to suppliers. */
const sidesOf = ({ tables }: Company) => [
  {
    side: 'sales' as const, party: 'customer' as const, open: 'receivable' as const, parties: tables.erp_customer, items: tables.erp_receivable, entries: tables.erp_receivable_entry,
    bills: tables.erp_sales_bill, lines: tables.erp_sales_bill_line, taxes: tables.erp_sales_bill_tax, payments: tables.erp_customer_payment, usual: 'received',
  },
  {
    side: 'purchase' as const, party: 'supplier' as const, open: 'payable' as const, parties: tables.erp_supplier, items: tables.erp_payable, entries: tables.erp_payable_entry,
    bills: tables.erp_purchase_bill, lines: tables.erp_purchase_bill_line, taxes: tables.erp_purchase_bill_tax, payments: tables.erp_supplier_payment, usual: 'paid',
  },
];
/** Posted once, also when it was reversed since. */
const wasPosted = (document: Row) => ['posted', 'reversed', 'reversal'].includes(document.status);

const money = (company: Company, say: Say) => {
  for (const { party, open, parties, items, entries, bills, payments, usual } of sidesOf(company)) {
    const itemOf = company.byId(items);
    const nameOf = (id: string) => {
      const one = itemOf(id);
      return one ? `${one.source_document_number}${one.order ? ' (deposit)' : ''}` : `(${id || 'none'})`;
    };
    const ofItem = grouped(entries, (one) => one[open]);
    for (const one of items) {
      const [name, amount] = [`Open item ${nameOf(one.id)}`, number(one.amount)];
      const [own, posted] = [ofItem.of(one.id), ofItem.of(one.id).filter((entry) => entry.kind === 'posted')];
      const left = sum(own, (entry) => number(entry.amount));
      if (number(one.open_amount) !== left) say(`${name}: ${shown(number(one.open_amount))} open, and its entries add up to ${shown(left)}`);
      if (posted.length !== 1 || number(posted[0].amount) !== amount) say(`${name}: ${shown(amount)} is its amount, and ${shown(sum(posted, (entry) => number(entry.amount)))} was posted on it`);
      // Rule 66: on no day is an item open for more than its amount, or with the other sign. So no deposit is used for more than it was.
      let onDay = 0n;
      for (const [day, rows] of grouped(inOrder(own, (entry) => entry.entry_date), (entry) => entry.entry_date).entries()) {
        onDay += sum(rows, (entry) => number(entry.amount));
        if (onDay < least(amount, 0n) || onDay > most(amount, 0n)) {
          say(`${name}: ${shown(onDay)} open at the end of ${day}, and its amount is ${shown(amount)}`);
          break;
        }
      }
    }
    // Rule 65: two entries, equal and opposite, each on one item and naming the other. Two items can be matched again after an Undo.
    const pair = (entry: Row) => [...[entry[open], entry.settled_with].sort(), entry.match_number, entry.entry_date, entry.posted_at, entry.reverses ? 'undo' : ''].join('|');
    for (const [, both] of grouped(entries.filter((one) => one.kind === 'matched'), pair).entries()) {
      const [one] = both;
      const other = both.filter((entry) => entry[open] === one.settled_with && entry.settled_with === one[open]);
      if (one[open] === one.settled_with || other.length * 2 !== both.length || sum(both, (entry) => number(entry.amount))) {
        say(`Match ${one.match_number} of ${one.entry_date}${one.reverses ? ', undone' : ''}: its entries are ${both.map((entry) => shown(number(entry.amount))).sort().join(' and ')}, not two that are opposite`);
      }
    }
    // Rule 66: Undo writes the opposite, once.
    const entryOf = company.byId(entries);
    for (const [id, undone] of grouped(entries.filter((one) => one.reverses), (one) => one.reverses).entries()) {
      const first = entryOf(id);
      if (!first || undone.length > 1 || undone[0][open] !== first[open] || number(undone[0].amount) !== -number(first.amount)) {
        say(`${nameOf(undone[0][open])}: ${undone.map((one) => shown(number(one.amount))).join(' and ')} takes back ${first ? shown(number(first.amount)) : 'nothing'}`);
      }
    }
    // Rule 84: the end of the statement. A write-off has no document of its own.
    const owed = new Map<string, { open: bigint; documents: bigint }>();
    const add = (row: Row, field: 'open' | 'documents', amount: bigint) => {
      const key = `${row[party]}|${row.currency}`;
      const one = owed.get(key) ?? { open: 0n, documents: 0n };
      one[field] += amount;
      owed.set(key, one);
    };
    for (const one of items) add(one, 'open', number(one.open_amount));
    for (const bill of bills.filter(wasPosted)) if (bill.kind !== 'settled_outside') add(bill, 'documents', bill.kind === 'credit' ? -number(bill.total) : number(bill.total));
    // A reversal repeats the payment's amount and counts with the opposite sign (rule 68).
    for (const payment of payments.filter(wasPosted)) add(payment, 'documents', (payment.kind === usual) === (payment.status === 'reversal') ? number(payment.amount) : -number(payment.amount));
    for (const entry of entries) if (entry.kind === 'written_off') add({ ...entry, [party]: itemOf(entry[open])?.[party] ?? '' }, 'documents', number(entry.amount));
    const code = company.byId(parties);
    for (const [key, one] of owed) {
      const [id, currency] = key.split('|');
      if (one.open !== one.documents) say(`${party === 'customer' ? 'Customer' : 'Supplier'} ${code(id)?.code} in ${currency}: ${shown(one.open)} is open, and documents and write-offs come to ${shown(one.documents)}`);
    }
  }
};

// 7. Tax and totals

const totals = (company: Company, say: Say) => {
  for (const { side, bills, lines, taxes } of sidesOf(company)) {
    const billOf = company.byId(bills);
    const linesOf = grouped(inOrder(lines, (one) => number(one.line_number)), (one) => one[`${side}_bill`]);
    const taxesOf = grouped(taxes, (one) => one[`${side}_bill`]);
    const lineOf = company.byId(lines);
    const rate = company.byId(company.tables.erp_tax_rate);
    const amounts = (rows: Row[]) => sum(rows, (one) => number(one.amount));
    /** The tax of one line of a bill: its share of the tax of its rate, lines below zero apart (rule 53). Tax typed over to match a paper changes what is owed, not this (rule 72). */
    const taxOfLine = (line: Row, decimals: number) => {
      const row = taxesOf.of(line[`${side}_bill`]).find((one) => one.tax_rate === line.tax_rate);
      if (!line.tax_rate || !row) return 0n;
      const ofRate = linesOf.of(line[`${side}_bill`]).filter((one) => one.tax_rate === line.tax_rate);
      const [below, above] = [ofRate.filter((one) => number(one.amount) < 0n), ofRate.filter((one) => number(one.amount) >= 0n)];
      const ofAll = yes(row.tax_typed) ? rounded(amounts(ofRate) * number(row.percentage), HUNDRED, decimals) : number(row.tax);
      const ofBelow = above.length ? rounded(amounts(below) * number(row.percentage), HUNDRED, decimals) : ofAll;
      const [own, tax] = number(line.amount) < 0n ? [below, ofBelow] : [above, ofAll - ofBelow];
      return shared(tax, own.map((one) => number(one.amount)), decimals)[own.findIndex((one) => one.id === line.id)];
    };
    const credits = grouped(lines.filter((one) => one.credited_line && wasPosted(billOf(one[`${side}_bill`]) ?? {}) && billOf(one[`${side}_bill`])?.status !== 'reversal'), (one) => one.credited_line);
    const reversal = new Map(bills.filter((one) => one.status === 'reversal').map((one) => [one.reverses, one]));
    /** What the credits before this one have left of the line it names, those that were reversed by then left out (rule 57). */
    const left = (line: Row, credit: Row, decimals: number) => {
      const named = lineOf(line.credited_line) as Row;
      const earlier = credits.of(named.id).filter((one) => {
        const document = billOf(one[`${side}_bill`]) as Row;
        if (document.id === credit.id) return number(one.line_number) < number(line.line_number);
        const undone = reversal.get(document.id);
        return document.posted_at < credit.posted_at && !(undone && undone.posted_at < credit.posted_at);
      });
      return {
        amount: number(named.amount) - amounts(earlier), tax: taxOfLine(named, decimals) - sum(earlier, (one) => number(one.tax)),
        quantity: number(named.base_quantity) - sum(earlier.filter((one) => !yes(one.price_only)), (one) => number(one.base_quantity)),
      };
    };

    for (const bill of bills.filter(wasPosted)) {
      const [name, own, ofRates, decimals] = [bill.bill_number, linesOf.of(bill.id), taxesOf.of(bill.id), company.decimalsOf(bill.currency)];
      const compare = (what: string, stored: string, worked: bigint, words = 'its lines give', allowed: bigint | null = 0n) => {
        if (allowed !== null && absolute(number(stored) - worked) > allowed) say(`${name}: ${shown(number(stored))} is its ${what}, and ${words} ${shown(worked)}`);
      };
      const inCompanyCurrency = (amount: bigint) => rounded(amount * ONE, number(bill.exchange_rate) || ONE, company.decimalsOf(company.currency));
      if (bill.status === 'reversal') {
        // Rule 59: every figure at its opposite, whatever the rate of the day is by now.
        const original = billOf(bill.reverses);
        const words = `${original?.bill_number} asks for`;
        for (const field of ['opening_amount', 'net', 'tax', 'total', 'company_amount']) compare(field.replaceAll('_', ' '), bill[field], -number(original?.[field] ?? ''), words);
        for (const [rows, theirs, key, fields] of [
          [own, linesOf.of(bill.reverses), 'line_number', ['amount', 'tax', 'company_amount']], [ofRates, taxesOf.of(bill.reverses), 'tax_rate', ['taxed_amount', 'tax']],
        ] as const) {
          if (rows.length !== theirs.length) say(`${name}: ${rows.length} rows where ${original?.bill_number} has ${theirs.length}`);
          for (const row of rows) {
            const first = theirs.find((one) => one[key] === row[key]);
            const of = key === 'tax_rate' ? rate(row.tax_rate)?.name : `line ${shown(number(row.line_number))}`;
            for (const field of fields) compare(`${field.replaceAll('_', ' ')} of ${of}`, row[field], -number(first?.[field] ?? ''), words);
          }
        }
        continue;
      }
      if (bill.kind === 'opening') {
        // Rule 60.
        compare('total', bill.total, number(bill.opening_amount), 'it was opened with');
        compare('net', bill.net, 0n, 'an opening document has');
        compare('tax', bill.tax, 0n, 'an opening document has');
        if (own.length || ofRates.length) say(`${name}: an opening document with lines`);
      } else {
        // What is typed to match a supplier's paper (rule 69). Whatever is more somebody has accepted (rule 71).
        const [accepted, fiveUnits] = [side === 'purchase' && bill.difference_accepted_by !== '', 5n * smallest(decimals)];
        const typedOver = (typed: string, allowed: bigint) => (!yes(typed) ? 0n : accepted ? null : allowed);
        const taxOfCredits = new Map<string, bigint>();
        for (const line of own) {
          const of = `line ${shown(number(line.line_number))}`;
          const price = rounded(number(line.quantity) * number(line.price) * (HUNDRED - number(line.discount)), HUNDRED * ONE, decimals);
          if (line.credited_line && !yes(line.price_only)) {
            const rest = left(line, bill, decimals);
            const share = rest.quantity ? rounded(rest.amount * number(line.base_quantity), rest.quantity, decimals) : 0n;
            // On a supplier's credit it may be typed over, up to what is left, which is compared below.
            compare(`amount of ${of}`, line.amount, share, 'its part of what is left on the bill line is', yes(line.amount_typed) ? null : 0n);
            // What a credit takes off a line is free up to what is left, which is compared below (rule 57), and so is what was billed outside (rule 60).
          } else compare(`amount of ${of}`, line.amount, price, 'quantity and price give', yes(line.amount_typed) && (line.credited_line || bill.kind === 'settled_outside') ? null : typedOver(line.amount_typed, fiveUnits));
          compare(`company amount of ${of}`, line.company_amount, inCompanyCurrency(number(line.amount)), 'its exchange rate gives');
          if (!line.credited_line) continue;
          const rest = left(line, bill, decimals);
          const tax = rest.amount ? rounded(rest.tax * number(line.amount), rest.amount, decimals) : 0n;
          compare(`tax of ${of}`, line.tax, tax, 'its part of what is left on the bill line is');
          if (number(line.amount) < 0n) say(`${name}: line ${shown(number(line.line_number))} credits ${shown(number(line.amount))}, which is below zero`);
          if (number(line.amount) > rest.amount) say(`${name}: line ${shown(number(line.line_number))} credits ${shown(number(line.amount))}, and only ${shown(rest.amount)} is left on the bill line`);
          taxOfCredits.set(line.tax_rate, (taxOfCredits.get(line.tax_rate) ?? 0n) + tax);
        }
        for (const id of new Set([...own, ...ofRates].map((one) => one.tax_rate).filter(Boolean))) {
          const [row, ofRate, of] = [ofRates.find((one) => one.tax_rate === id), own.filter((one) => one.tax_rate === id), rate(id)?.name];
          const percentage = number(row?.percentage ?? rate(id)?.percentage ?? '');
          const tax = rounded(amounts(ofRate.filter((one) => !one.credited_line)) * percentage, HUNDRED, decimals) + (taxOfCredits.get(id) ?? 0n);
          compare(`taxed amount of ${of}`, row?.taxed_amount ?? '', amounts(ofRate));
          compare(`tax of ${of}`, row?.tax ?? '', tax, 'its lines give', typedOver(row?.tax_typed ?? '', most(fiveUnits, absolute(tax) / 100n)));
        }
        compare('net', bill.net, amounts(own));
        compare('tax', bill.tax, sum(ofRates, (one) => number(one.tax)), 'its rates give');
        compare('total', bill.total, amounts(own) + sum(ofRates, (one) => number(one.tax)), 'its lines and rates give');
        if (side === 'purchase' && bill.kind !== 'settled_outside') compare('total on the paper', bill.total_on_paper, number(bill.total), 'its total is');
      }
      compare('company amount', bill.company_amount, inCompanyCurrency(number(bill.total)), 'its exchange rate gives');
    }
  }
};

// 8. Value

const value = ({ tables, byId, item, currency, decimalsOf }: Company, say: Say) => {
  const rowsOf = grouped(tables.erp_value_ledger, (one) => one.stock_ledger);
  const [values, costs] = [grouped(tables.erp_value_ledger, (one) => one.item), grouped(tables.erp_item_cost, (one) => one.item)];
  const [quantities, amounts] = [(rows: Row[]) => sum(rows, (one) => number(one.quantity)), (rows: Row[]) => sum(rows, (one) => number(one.amount))];
  const worth = (row: Row) => amounts(rowsOf.of(row.id));
  const byPosting = (rows: Row[]) => inOrder(rows, (one) => one.posted_at, (one) => one.source_document_number, (one) => number(one.source_line_number), (one) => one.id);
  const [ledgerOf, receiptLine] = [byId(tables.erp_stock_ledger), byId(tables.erp_purchase_receipt_line)];
  const reversed = new Set(tables.erp_stock_ledger.map((one) => one.reverses));
  const ofLine = grouped(tables.erp_stock_ledger.filter((one) => !one.reverses), (one) => one.source_line);
  /** The row with which these goods had come in, if they go back: by a reversal, or by a return that names their receipt. */
  const cameWith = (row: Row) => (number(row.quantity) > 0n ? undefined : row.reverses ? ledgerOf(row.reverses) : ofLine.of(receiptLine(row.source_line)?.returned_line ?? '')[0]);
  const wentBack = grouped(byPosting(tables.erp_stock_ledger).filter((one) => !reversed.has(one.id) && cameWith(one)), (one) => cameWith(one)!.id);
  /**
   * What the goods that go back came in at, or null for what does not go back. Of a receipt they are what the ledger values at the average, because their price went with them; all of them are one amount, which the returns share. Where
   * others of the same receipt have no cost either, the ledger has both as one: then this says what the app has.
   */
  const cameInAt = (row: Row) => {
    const came = cameWith(row);
    if (!came || reversed.has(row.id)) return null;
    const [back, averaged] = [inOrder(wentBack.of(came.id), (one) => one.ledger_date, (one) => one.posted_at, (one) => one.source_document_number, (one) => number(one.source_line_number), (one) => one.id), rowsOf.of(came.id).filter((one) => one.kind === 'average')];
    if (quantities(averaged) !== -quantities(back)) return -worth(row);
    return shared(amounts(averaged), back.map((one) => -number(one.quantity)), decimalsOf(currency))[back.indexOf(row)];
  };
  // For which work order goods left or came back.
  const workOf = new Map([...tables.erp_material_issue, ...tables.erp_production_report].map((one) => [one.id, one.work_order]));
  /**
   * What left for a work order and was undone on the same day (the end of rule 133, docs/stages/04/design.md): it leaves and comes in at one amount, the average at which everything else leaves, worked out without either.
   * `parts` are what each row that undoes something takes, of the lines of its order, item and batch the one posted last first; `beyond` is what it brings back that had not left on this day: it had left earlier, or never. Its amount is the app's, so a cent between the two parts is not seen here.
   */
  const undoneIn = (day: Row[]) => {
    const work = (row: Row) => [workOf.get(row.source_record) ?? '', row.batch].join(' ');
    const lines = byPosting(day.filter((one) => number(one.quantity) < 0n && !one.reverses && workOf.get(one.source_record)));
    const stays = new Map(lines.map((one) => [one, -number(one.quantity)]));
    const parts = new Map<Row, { line: Row; quantity: bigint }[]>();
    const beyond = new Map<Row, bigint>();
    // The published version has no such rule, and no costs of work orders.
    if (!tables.erp_work_order_cost.length) return { stays: new Map<Row, bigint>(), parts, beyond };
    for (const row of day) {
      const line = row.reverses ? lines.find((one) => one.id === row.reverses) : undefined;
      if (!line) continue;
      parts.set(row, [{ line, quantity: number(row.quantity) }]);
      stays.set(line, 0n);
    }
    // A return that is reversed counts for nothing (rule 129).
    for (const row of byPosting(day.filter((one) => number(one.quantity) > 0n && one.reason === 'brought_back' && !one.reverses && !reversed.has(one.id) && workOf.get(one.source_record)))) {
      let left = number(row.quantity);
      const taken = [...lines].reverse().filter((one) => work(one) === work(row)).flatMap((line) => {
        const quantity = least(left, stays.get(line)!);
        [left] = [left - quantity, stays.set(line, stays.get(line)! - quantity)];
        return quantity ? [{ line, quantity }] : [];
      });
      if (!taken.length) continue;
      parts.set(row, taken);
      if (left) beyond.set(row, left);
    }
    return { stays, parts, beyond };
  };
  const undoneOn = new Map([...grouped(tables.erp_stock_ledger.filter((one) => one.reason !== 'transfer'), (one) => `${one.ledger_date}|${one.item}`).entries()].map(([key, day]) => [key, undoneIn(day)] as const));
  // Items that go round in a circle on one day (rule 133). An order takes what it used on a day to its product when pieces of it came into stock on that day, by a report that is not reversed: those that wait or are held are not made yet (rule 211).
  // Finish needs no look of its own. An order in a circle with nothing made on that day used what its earlier pieces went into, so it is not settled (rule 131) and takes nothing round.
  const madeOn = new Set(tables.erp_stock_ledger.filter((one) => one.reason === 'made' && !one.reverses && !reversed.has(one.id)).map((one) => `${workOf.get(one.source_record)}|${one.ledger_date}`));
  const orders = byId(tables.erp_work_order);
  /** By day, from each item that an order used to its product, with the lines that used it. What was undone on the day was not used. */
  const rounds = grouped([...undoneOn].flatMap(([key, { stays }]) => [...stays].flatMap(([line, quantity]) => {
    const [day, from] = key.split('|');
    const order = orders(workOf.get(line.source_record)!)!;
    return quantity && madeOn.has(`${order.id}|${day}`) ? [{ day, from, to: order.product, line, quantity }] : [];
  })), (one) => one.day);
  /** The lines of an item that belong to a circle on a day: from the product a way leads back to the item. */
  const inCircle = (id: string, day: string) => {
    const reached = (start: string) => {
      const all = new Set([start]);
      for (const at of all) for (const { from, to } of rounds.of(day)) if (from === at) all.add(to);
      return all;
    };
    return rounds.of(day).filter(({ from, to }) => from === id && reached(to).has(id));
  };
  // A transfer has no value of its own (rule 73).
  for (const [id, ledger] of grouped(tables.erp_stock_ledger.filter((one) => one.reason !== 'transfer'), (one) => one.item).entries()) {
    const [name, own, [cost]] = [item(id), values.of(id), costs.of(id)];
    for (const row of ledger) {
      const valued = quantities(rowsOf.of(row.id));
      if (valued !== number(row.quantity)) say(`${name} on ${row.source_document_number} line ${shown(number(row.source_line_number))}: ${shown(number(row.quantity))} moved, and ${shown(valued)} is valued`);
    }
    if (number(cost?.value) !== amounts(own)) say(`${name}: its stock is worth ${shown(number(cost?.value))}, and its value rows add up to ${shown(amounts(own))}`);
    if (number(cost?.quantity) !== quantities(ledger)) say(`${name}: ${shown(number(cost?.quantity))} in stock are worth that, and its ledger rows add up to ${shown(quantities(ledger))}`);
    // Rule 81: without stock there is no value, on every day.
    const days = [...new Set([...ledger.map((one) => one.ledger_date), ...own.map((one) => one.value_date)])].sort();
    const [movedOn, valuedOn] = [grouped(ledger, (one) => one.ledger_date), grouped(own, (one) => one.value_date)];
    let [onDay, valueOnDay, start, startValue] = [0n, 0n, 0n, 0n];
    for (const day of days) {
      onDay += quantities(movedOn.of(day));
      valueOnDay += amounts(valuedOn.of(day));
      if (!onDay && valueOnDay) say(`${name}: nothing in stock at the end of ${day}, and that is worth ${shown(valueOnDay)}`);
      // Rule 77, with all that is known of the day by now: what goes back leaves at what it came in at and is taken off first, and the rest shares what is left.
      const undone = undoneOn.get(`${day}|${id}`) ?? undoneIn([]);
      // What a circle used is valued first, at the average of the end of the day before and for no more than there was; what it used beyond that goes out at zero.
      const circle = inOrder(inCircle(id, day), ({ line }) => line.posted_at, ({ line }) => line.source_document_number, ({ line }) => number(line.source_line_number), ({ line }) => line.id);
      let there = most(start, 0n);
      const within = circle.map(({ quantity }) => { const some = least(quantity, there); there -= some; return some; });
      const taken = sum(within, (one) => one);
      const firstOut = new Map(shared(taken ? rounded(taken * startValue, start, decimalsOf(currency)) : 0n, within, decimalsOf(currency)).map((amount, i) => [circle[i].line, amount]));
      const [begins, beginsValue] = [start - sum(circle, ({ quantity }) => quantity), startValue - sum([...firstOut.values()], (one) => one)];
      const inside = movedOn.of(day).filter((one) => number(one.quantity) > 0n && !undone.parts.has(one));
      const out = movedOn.of(day).filter((one) => number(one.quantity) < 0n && !firstOut.has(one));
      /** What there is without what was undone on its day, and what of it goes back. `amount` is what the returns are worth for what they brought back beyond it. */
      const without = (amount: bigint) => {
        let [has, hasValue] = [begins + quantities(inside) + sum([...undone.beyond.values()], (one) => one), beginsValue + sum(inside, worth) + amount];
        const back = new Map(out.flatMap((row) => { const at = cameInAt(row); return at === null ? [] : [[row, at] as const]; }));
        const [left, leftValue] = [has + sum([...back.keys()], (one) => number(one.quantity)), hasValue - sum([...back.values()], (at) => at)];
        // Unless goods would stay without a value, or a value without goods: then it leaves like everything else.
        if (left > 0n ? leftValue <= 0n : left < 0n || leftValue !== 0n) back.clear();
        if (back.size) [has, hasValue] = [left, leftValue];
        const at = (quantity: bigint) => (has > 0n ? rounded(quantity * hasValue, has, decimalsOf(currency)) : 0n);
        return { has, hasValue, back, at };
      };
      const undoneWorth = ({ at }: { at: (quantity: bigint) => bigint }, row: Row) => sum(undone.parts.get(row)!, ({ quantity }) => at(quantity));
      // What a return brought back beyond is worth the rest of it, and that rest is part of the average at which the other part comes back.
      const beyond = [...undone.beyond.keys()];
      let rest = sum(beyond, (row) => rounded(worth(row) * undone.beyond.get(row)!, number(row.quantity), decimalsOf(currency)));
      for (let i = 0; i < 20 && beyond.length; i++) {
        const now = without(rest);
        rest = sum(beyond, (row) => worth(row) - undoneWorth(now, row));
      }
      const pool = without(rest);
      const { back } = pool;
      let { has, hasValue } = pool;
      for (const [row, at] of back) if (at !== -worth(row)) say(`${name} on ${row.source_document_number} line ${shown(number(row.source_line_number))}: went back at ${shown(-worth(row))}, and it had come in at ${shown(at)}`);
      const undoneAt = new Map<Row, bigint>();
      for (const [row, parts] of undone.parts) {
        for (const { line, quantity } of parts) undoneAt.set(line, (undoneAt.get(line) ?? 0n) + pool.at(quantity));
        if (!undone.beyond.has(row) && undoneWorth(pool, row) !== worth(row)) say(`${name} on ${row.source_document_number} line ${shown(number(row.source_line_number))}: came back at ${shown(worth(row))}, and what had left on ${day} gives ${shown(undoneWorth(pool, row))}`);
      }
      for (const [line, amount] of firstOut) {
        const [expected, left] = [amount + (undoneAt.get(line) ?? 0n), -amounts(rowsOf.of(line.id).filter((one) => one.kind !== 'taken_off'))];
        if (left !== expected) say(`${name} on ${line.source_document_number} line ${shown(number(line.source_line_number))}: left at ${shown(left)}, and the average before ${day}, on which it went round in a circle, gives ${shown(expected)}`);
      }
      // Where the circle took the last of the item, what is left of its value is taken off.
      const [off, lost] = [-amounts(movedOn.of(day).flatMap((one) => rowsOf.of(one.id)).filter((one) => one.kind === 'taken_off')), firstOut.size && !has ? hasValue : 0n];
      if (off !== lost) say(`${name}: ${shown(off)} is taken off on ${day}, and a circle that took the last of it leaves ${shown(lost)}`);
      let leaving = byPosting(out.filter((one) => !back.has(one)));
      while (leaving.length) {
        const leaves = (row: Row) => undone.stays.get(row) ?? -number(row.quantity);
        const share = (row: Row) => (has > 0n ? rounded(leaves(row) * hasValue, has, decimalsOf(currency)) : 0n) + (undoneAt.get(row) ?? 0n);
        // The reversal of a report has one line for all the rows that brought its pieces into stock (rule 211), and the rule does not say which of them is first.
        const first = leaving.filter((one) => one.source_record === leaving[0].source_record && one.source_line_number === leaving[0].source_line_number);
        const row = first.find((one) => share(one) === -worth(one)) ?? first[0];
        if (share(row) !== -worth(row)) say(`${name} on ${row.source_document_number} line ${shown(number(row.source_line_number))}: left at ${shown(-worth(row))}, and the average of ${day} gives ${shown(share(row))}`);
        [has, hasValue] = [has - leaves(row), hasValue - share(row) + (undoneAt.get(row) ?? 0n)];
        leaving = leaving.filter((one) => one !== row);
      }
      start += quantities(movedOn.of(day));
      startValue += sum(movedOn.of(day), worth);
    }
  }
  // Rule 132: what each work order cost is on what it made, in progress or lost. The published version has no such costs.
  if (!tables.erp_work_order_cost.length) return;
  const [costOf, lost] = [grouped(tables.erp_work_order_cost, (one) => one.work_order), grouped(tables.erp_production_loss, (one) => one.source_record)];
  const orderOf = new Map(tables.erp_production_report.map((one) => [one.id, one.work_order]));
  const madeFor = grouped(tables.erp_stock_ledger.filter((one) => one.reason === 'made' && orderOf.has(one.source_record)), (one) => orderOf.get(one.source_record)!);
  for (const order of tables.erp_work_order.filter((one) => number(one.revision) > 0n)) {
    const [cost] = costOf.of(order.id);
    if (!cost) { say(`${order.order_number}: nothing says what it cost`); continue; }
    const made = sum(madeFor.of(order.id), worth);
    if (number(cost.made_value) !== made) say(`${order.order_number}: what it made is said to be worth ${shown(number(cost.made_value))}, and its value rows add up to ${shown(made)}`);
    const found = number(cost.made_value) + number(cost.in_progress) + amounts(lost.of(order.id));
    const spent = number(cost.material) + number(cost.work) + number(cost.outside);
    if (spent !== found) say(`${order.order_number}: it cost ${shown(spent)}, and ${shown(found)} is on what it made, in progress or lost`);
  }
};

// 9. The books

/** Rule 89: a closing counts until accounts are opened after it to a day before its last one. */
const countingClosings = (closings: Row[]) => {
  const sorted = inOrder(closings, (one) => number(one.turn));
  return sorted.filter((one, i) => !yes(one.reopens) && sorted.slice(i + 1).every((later) => !yes(later.reopens) || later.closed_through >= one.closed_through));
};

const books = (company: Company, say: Say) => {
  const { tables, byId } = company;
  const counting = countingClosings(tables.erp_accounts_closing);
  const worthOn = (day: string) => sum(tables.erp_value_ledger.filter((one) => one.value_date <= day), (one) => number(one.amount));
  for (const closing of tables.erp_accounts_closing.filter((one) => one.figures)) {
    const { from, stock } = JSON.parse(closing.figures) as { from: string | null; stock: { start: string; end: string; changes: Record<string, string> } };
    const [name, start, end] = [`The month in figures through ${closing.closed_through}`, number(stock.start), number(stock.end)];
    const changes = sum(Object.values(stock.changes), number);
    if (start + changes !== end) say(`${name}: ${shown(start)} at the start and ${shown(changes)} of changes, and ${shown(end)} at the end`);
    if (!counting.includes(closing)) continue;
    if (end !== worthOn(closing.closed_through)) say(`${name}: ${shown(end)} at the end, and the value rows through that day add up to ${shown(worthOn(closing.closed_through))}`);
    const before = from ? sum(tables.erp_value_ledger.filter((one) => one.value_date < from), (one) => number(one.amount)) : 0n;
    if (start !== before) say(`${name}: ${shown(start)} at the start, and the value rows before it add up to ${shown(before)}`);
  }

  const exports = inOrder(tables.erp_accounting_export.filter((one) => one.status === 'made'), (one) => one.collected_at);
  const [filesOf, rowsOf] = [grouped(tables.erp_export_file, (one) => one.accounting_export), grouped(tables.erp_export_row, (one) => one.export_file)];
  const sheet = (made: Row, name: string) => filesOf.of(made.id).filter((one) => one.sheet === name).flatMap((one) => rowsOf.of(one.id));

  // Rule 91: every entry of the journal balances, and those through a closed day have booked the stock value of that day.
  const journal = exports.flatMap((made) => sheet(made, 'cost_journal'));
  for (const made of exports) {
    for (const [, rows] of grouped(sheet(made, 'cost_journal'), (one) => `${one.closed_through}|${one.date}`).entries()) {
      const [debit, credit] = [sum(rows, (one) => number(one.debit)), sum(rows, (one) => number(one.credit))];
      if (debit !== credit) say(`${made.export_number}: the cost journal of ${rows[0].date} through ${rows[0].closed_through} has ${shown(debit)} of debit and ${shown(credit)} of credit`);
    }
  }
  const booked = new Set(exports.flatMap((made) => (made.closings ? JSON.parse(made.closings) as string[] : [])));
  for (const closing of counting.filter((one) => booked.has(one.id))) {
    const stock = sum(journal.filter((one) => one.booked_for === 'stock' && one.date <= closing.closed_through), (one) => number(one.debit) - number(one.credit));
    if (stock !== worthOn(closing.closed_through)) say(`The cost journals through ${closing.closed_through} book ${shown(stock)} of stock, and it is worth ${shown(worthOn(closing.closed_through))}`);
  }

  // Rule 90: what each export holds.
  for (const { side, open, bills, payments, entries, items, usual } of sidesOf(company)) {
    const documents = [
      ...bills.map((one) => ({ ...one, number: one.bill_number, date: one.bill_date })), ...payments.map((one) => ({ ...one, number: one.payment_number, date: one.payment_date })),
    ].filter(wasPosted) as Row[];
    const [documentOf, itemOf] = [byId(documents), byId(items)];
    const documentsOf = (entry: Row) => [entry[open], entry.settled_with].map((one) => documentOf(itemOf(one)?.source_record ?? '')).filter((one) => one !== undefined);
    const settling = entries.filter((one) => one.kind !== 'posted');
    const heldBy = grouped(tables.erp_export_match.filter((one) => one[`${open}_entry`]), (one) => one[`${open}_entry`]);
    const nameOf = (entry: Row) => (entry.kind === 'matched' ? `match ${entry.match_number}` : `write-off on ${itemOf(entry[open])?.source_document_number}`) + ` of ${entry.entry_date}${entry.reverses ? ', undone' : ''}`;
    const sameMonth = (a: string, b: string) => a.slice(0, 7) === b.slice(0, 7);
    const before = new Set<string>();
    for (const made of exports) {
      const reached = (one: Row, date: string) => one.posted_at <= made.collected_at && date <= made.through;
      const collected = documents.filter((one) => !['opening', 'settled_outside'].includes(one.kind) && reached(one, one.date) && !before.has(one.accounting_export));
      const together = byId(collected);
      const cancelled = new Set(collected.flatMap((one) => {
        const original = together(one.reverses);
        return original && sameMonth(original.date, one.date) ? [one.id, original.id] : [];
      }));
      const settled = settling.filter((one) => reached(one, one.entry_date) && !heldBy.of(one.id).some((held) => before.has(held.accounting_export)));
      const settledTogether = byId(settled);
      const undone = new Set(settled.flatMap((one) => {
        const first = settledTogether(one.reverses);
        return first && sameMonth(first.entry_date, one.entry_date) ? [one.id, first.id] : [];
      }));
      const leftOut = (entry: Row) => {
        const both = documentsOf(entry);
        return undone.has(entry.id) || both.some((one) => cancelled.has(one.id)) || both.some((one) => one.kind === 'opening' && both.some((other) => other.reverses === one.id));
      };
      const compare = (what: string, should: boolean, does: boolean) => {
        if (should !== does) say(`${made.export_number}: ${what} ${does ? 'is in it and does not belong there' : 'is missing'}`);
      };
      const expected = new Set([...collected.filter((one) => !cancelled.has(one.id)), ...settled.filter((one) => !leftOut(one))].map((one) => one.id));
      for (const one of documents) compare(one.number, expected.has(one.id), one.accounting_export === made.id);
      for (const one of settling) compare(nameOf(one), expected.has(one.id), heldBy.of(one.id).some((held) => held.accounting_export === made.id));

      // Its rows are those documents once each, with their sums. A reversal has a minus, a credit has not (rule 91).
      const own = documents.filter((one) => one.accounting_export === made.id);
      const [rows, lines, taxes] = [sheet(made, `${side}_bills`), sheet(made, `${side}_bill_lines`), sheet(made, `${side}_bill_taxes`)];
      const paid = sheet(made, usual === 'received' ? 'customer_payments' : 'supplier_payments');
      const amountOf = (found: Row[], field: string) => sum(found, (one) => number(one[field]));
      const check = (what: string, stored: bigint, worked: bigint, words: string) => {
        if (stored !== worked) say(`${made.export_number}: ${what} with ${shown(stored)}, and ${words} ${shown(worked)}`);
      };
      for (const one of own) {
        const payment = one.payment_number !== undefined;
        const found = (payment ? paid : rows).filter((row) => row.document === one.number);
        if (found.length !== 1) {
          say(`${made.export_number}: ${one.number} is on ${found.length} rows`);
          continue;
        }
        if (payment) check(`${one.number}`, number(found[0].amount), one.status === 'reversal' ? -number(one.amount) : number(one.amount), 'its amount is');
        else {
          check(`${one.number}`, number(found[0].total), number(one.total), 'its total is');
          check(`the company amount of ${one.number}`, number(found[0].company_amount), number(one.company_amount), 'on it stands');
          check(`the net and the tax of ${one.number}`, number(found[0].amount) + number(found[0].tax), number(one.total), 'its total is');
          check(`the lines of ${one.number}`, amountOf(lines.filter((row) => row.document === one.number), 'amount'), number(found[0].amount), 'its row has');
          check(`the taxes of ${one.number}`, amountOf(taxes.filter((row) => row.document === one.number), 'tax'), number(found[0].tax), 'its row has');
        }
      }
      for (const row of [...rows, ...paid]) if (!own.some((one) => one.number === row.document)) say(`${made.export_number}: a row for ${row.document}, which it does not hold`);
      // A match stands once with the amount that it settled, on the item above zero, and a write-off with the sign of its item.
      const amounts = settling.filter((one) => heldBy.of(one.id).some((held) => held.accounting_export === made.id) && (one.kind === 'written_off' || number(itemOf(one[open])?.amount ?? '') > 0n));
      const numbers = new Set(documents.map((one) => one.number));
      const settledRows = sheet(made, 'matches').filter((row) => numbers.has(row.document));
      if (settledRows.length !== amounts.length) say(`${made.export_number}: ${settledRows.length} rows of matches and write-offs of ${side === 'sales' ? 'customers' : 'suppliers'}, and it holds ${amounts.length}`);
      check(`matches and write-offs of ${side === 'sales' ? 'customers' : 'suppliers'}`, amountOf(settledRows, 'amount'), -amountOf(amounts, 'amount'), 'their entries come to');
      before.add(made.id);
    }
    for (const one of settling) if (heldBy.of(one.id).length > 1) say(`The ${nameOf(one)} is in ${heldBy.of(one.id).length} exports`);
  }
};

// 10. Nothing posted changes

/** The documents, the tables of their lines and the field in which a line names its document. */
const DOCUMENTS = [
  ['erp_stock_movement', 'movement_number', 'movement_date', { erp_stock_movement_line: 'stock_movement' }], ['erp_stock_count', 'count_number', '', { erp_stock_count_line: 'stocktake' }],
  ['erp_purchase_receipt', 'receipt_number', 'receipt_date', { erp_purchase_receipt_line: 'purchase_receipt' }], ['erp_delivery', 'delivery_number', 'delivery_date', { erp_delivery_line: 'delivery' }],
  ['erp_material_issue', 'issue_number', 'issue_date', { erp_material_issue_line: 'material_issue' }], ['erp_production_report', 'report_number', 'report_date', {}],
  ['erp_sales_bill', 'bill_number', 'bill_date', { erp_sales_bill_line: 'sales_bill', erp_sales_bill_tax: 'sales_bill' }],
  ['erp_purchase_bill', 'bill_number', 'bill_date', { erp_purchase_bill_line: 'purchase_bill', erp_purchase_bill_tax: 'purchase_bill' }],
  ['erp_customer_payment', 'payment_number', 'payment_date', { erp_customer_payment_line: 'customer_payment' }], ['erp_supplier_payment', 'payment_number', 'payment_date', { erp_supplier_payment_line: 'supplier_payment' }],
  ['erp_cost_entry', 'entry_number', 'entry_date', { erp_cost_entry_line: 'cost_entry' }],
] as const;
/** Rows that are posted from the start, with the field of their day. */
const LEDGERS = [['erp_stock_ledger', 'ledger_date'], ['erp_value_ledger', 'value_date'], ['erp_receivable', 'item_date'], ['erp_payable', 'item_date'], ['erp_receivable_entry', 'entry_date'], ['erp_payable_entry', 'entry_date']] as const;

/** What a later document may change on a posted row, and which document that is. Any other field stays. */
const MAY_CHANGE: Record<string, Record<string, string>> = {
  erp_stock_movement_line: { billed_quantity: 'a bill or credit', to_bill_quantity: 'a bill, a credit or the reversal', not_here_quantity: 'a bill, a credit or the reversal' },
  erp_sales_bill: { accounting_export: 'an export', due_date: '*Change Due Date* (rule 54)' },
  erp_purchase_bill: { accounting_export: 'an export', due_date: '*Change Due Date* (rule 54)' },
  erp_customer_payment: { accounting_export: 'an export' },
  erp_supplier_payment: { accounting_export: 'an export' },
  erp_purchase_bill_line: { credited_short: 'a credit, when nothing on the line is billed any more (rule 74)' },
  erp_cost_entry_line: { goods_gone: 'the return or reversal that takes the last of the goods (rule 76)' },
  ...Object.fromEntries(['erp_receivable', 'erp_payable'].map((table) => [table, {
    open_amount: 'a match or write-off', paid_amount: 'a match with a payment', credited_amount: 'a match with a credit', written_off_amount: 'a write-off', payment_state: 'any of these', due_date: '*Change Due Date* (rule 54)',
  }])),
};
/** The platform's note of when and by whom one of these changes was written. */
const STAMPS = ['updated_at', 'updated_by'];

/** The posted rows as they were when they were first seen: table and id, with a name for people. */
type Memory = Map<string, { name: string; row: Row }>;
export const newMemory = (): Memory => new Map();

const postedRows = (tables: Tables) => {
  const rows: Memory = new Map();
  const add = (table: string, name: string, row: Row) => rows.set(`${table}|${row.id}`, { name, row });
  for (const [table, field, , lineTables] of DOCUMENTS) {
    const posted = new Map(tables[table].filter(wasPosted).map((one) => [one.id, one[field]]));
    for (const one of tables[table]) if (posted.has(one.id)) add(table, one[field], one);
    for (const [lines, parent] of Object.entries(lineTables)) {
      for (const one of tables[lines as keyof Tables]) if (posted.has(one[parent])) add(lines, `${posted.get(one[parent])} ${one.line_number ? `line ${shown(number(one.line_number))}` : 'tax'}`, one);
    }
  }
  for (const [table, day] of LEDGERS) for (const one of tables[table]) add(table, `The row of ${one.source_document_number} of ${one[day]} in ${table}`, one);
  return rows;
};

const unchanged = ({ tables }: Company, memory: Memory, say: Say) => {
  const now = postedRows(tables);
  const reversals = new Set(DOCUMENTS.flatMap(([table]) => tables[table].filter((one) => one.status === 'reversal').map((one) => one.reverses)));
  const exports = new Set(tables.erp_accounting_export.map((one) => one.id));
  for (const [key, { name, row }] of memory) {
    const [table, id] = key.split('|');
    const is = now.get(key)?.row;
    if (!is) {
      say(`${name} was posted and is gone`);
      continue;
    }
    for (const [field, was] of Object.entries(row)) {
      if (is[field] === was || is[field] === undefined || STAMPS.includes(field)) continue;
      // A document says that it was reversed, and so do its lines, once there is its reversal (rule 18).
      const reversed = is[field] === 'reversed' && ((field === 'status' && reversals.has(id)) || field === 'document_status');
      const allowed = field === 'accounting_export' ? !is[field] || exports.has(is[field]) : true;
      if (!reversed && !(MAY_CHANGE[table]?.[field] && allowed)) say(`${name}: its ${field} was ${was || 'empty'} and is ${is[field] || 'empty'}`);
    }
  }
  for (const [key, one] of now) if (!memory.has(key)) memory.set(key, one);
};

/** Nothing gets into a period while it is closed (rules 13, 73 and 86). A period can be opened again. */
const closedPeriods = ({ tables }: Company, say: Say) => {
  const closedThrough = (closings: Row[]) => {
    const sorted = inOrder(closings, (one) => number(one.turn)).reverse();
    return (moment: string) => sorted.find((one) => one.created_at < moment)?.closed_through ?? '';
  };
  const [stock, accounts] = [closedThrough(tables.erp_stock_closing), closedThrough(tables.erp_accounts_closing)];
  const look = (row: Row, day: string, name: string, onlyStock = false) => {
    if (day <= accounts(row.posted_at)) say(`${name} was posted into the accounts closed through ${accounts(row.posted_at)}`);
    else if (onlyStock && day <= stock(row.posted_at)) say(`${name} was posted into the stock closed through ${stock(row.posted_at)}`);
  };
  for (const [table, field, date] of DOCUMENTS) if (date) for (const one of tables[table].filter(wasPosted)) look(one, one[date], `${one[field]} of ${one[date]}`);
  for (const [table, date] of LEDGERS) {
    if (table !== 'erp_receivable' && table !== 'erp_payable') for (const one of tables[table]) look(one, one[date], `The row of ${one.source_document_number} of ${one[date]} in ${table}`, table === 'erp_stock_ledger');
  }
};

/**
 * One sentence for each thing that does not hold, and none when everything adds up. `memory` holds the posted rows between two calls (the tenth check), and
 * with `costsAreWorkedOut` the value and the books are looked at too: the caller has waited until the costing job had run.
 */
export const whatDoesNotAddUp = async (database: TestDatabase, options: { memory?: Memory; costsAreWorkedOut?: boolean } = {}): Promise<string[]> => {
  const found: string[] = [];
  const all = company(await read(database));
  const run = (title: string, check: (company: Company, say: Say) => void) => check(all, (sentence) => found.push(`${title}: ${sentence}`));
  run('Stock', stock);
  run('Stock', ledgerRows);
  run('Orders', orders);
  run('Reservations', reservations);
  run('Work orders', workOrders);
  run('Money', money);
  run('Tax and totals', totals);
  if (options.costsAreWorkedOut) {
    run('Value', value);
    run('Books', books);
  }
  run('Posted', (one, say) => unchanged(one, options.memory ?? newMemory(), say));
  run('Closed', closedPeriods);
  return found;
};
