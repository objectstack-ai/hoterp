import type { Side } from '../../objects/money.js';
import type { Ctx, Row } from '../context.js';
import { allOf, inChunks, rowsById } from '../records.js';
import type { AccountsOf } from './account-names.js';
import { SIDES, type Export } from './collecting.js';
import type { ExportSheet } from './sheet-names.js';

/**
 * The accounts that something was exported with: rule 91 of docs/stages/03/design.md. An account that is changed holds for what is exported from then on, and what takes back something exported goes where that stands.
 * The rows of an export stay as they are, so they say it.
 */
/** By the export and the number of a document, and the number of the line where the spreadsheet has lines. */
const nameOf = (accounting_export: string, document: string, line_number: unknown = '') => `${accounting_export} ${document} ${line_number == null || line_number === '' ? '' : Number(line_number)}`;
const rowsOfSheet = async (ctx: Ctx, sheet: ExportSheet, documents: { accounting_export: string; number: string }[]) => {
  const found = new Map<string, string | null>();
  if (!documents.length) return found;
  const files = new Map((await allOf(ctx, 'erp_export_file', { sheet, accounting_export: { $in: [...new Set(documents.map(({ accounting_export }) => accounting_export))] } }, ['accounting_export'])).map((file) => [file.id, file.accounting_export]));
  for (const some of inChunks([...new Set(documents.map(({ number }) => number))], 100)) {
    const rows = files.size ? await allOf(ctx, 'erp_export_row', { export_file: { $in: [...files.keys()] }, document: { $in: some } }, ['export_file', 'document', 'line_number', 'account']) : [];
    for (const { export_file, document, line_number, account } of rows) found.set(nameOf(files.get(export_file)!, document!, line_number), account || null);
  }
  return found;
};

/** The accounts of these payments, those that take back an exported one with the account that it was exported with. `now` is the account of the money account. */
export const accountsOfPayments = async (ctx: Ctx, side: Side, payments: Row[], now: (payment: Row) => string | null) => {
  const originals = await rowsById(ctx, SIDES[side].payment, payments.map(({ reverses }) => reverses), ['payment_number', 'accounting_export']);
  const exported = await rowsOfSheet(ctx, side === 'sales' ? 'customer_payments' : 'supplier_payments',
    [...originals.values()].filter(({ accounting_export }) => accounting_export).map(({ accounting_export, payment_number }) => ({ accounting_export, number: payment_number })));
  return (payment: Row): string | null => {
    const original = originals.get(payment.reverses);
    const name = original?.accounting_export && nameOf(original.accounting_export, original.payment_number);
    return name && exported.has(name) ? exported.get(name)! : now(payment);
  };
};

const LINE = ['line_number', 'item', 'category', 'credited_line'];
/**
 * The accounts that these lines of bills are exported with in this export, by their ids. The line of a reversal takes the account of the line it reverses, and a credit line that names a line that of this one, when the
 * other is in an export. Goods for stock on what a supplier bills stand on *cost of goods* as it is now, because the row of the cost journal against them does.
 */
export const accountsOfLines = async (ctx: Ctx, made: Export, accounts: AccountsOf, side: Side, lines: Row[]): Promise<Map<string, string | null>> => {
  const { bill } = SIDES[side];
  const field = bill.slice('erp_'.length);
  const { items, accountOf } = await accounts(side, lines);
  const of = new Map(lines.map((line) => [line.id as string, accountOf(line)]));
  const others = lines.filter(({ item }) => side === 'sales' || !item || items.get(item)?.kind === 'service');
  const bills = await rowsById(ctx, bill, others.map((line) => line[field]), ['reverses']);
  const reversed = new Map<string, Row>();
  for (const some of inChunks([...new Set([...bills.values()].flatMap(({ reverses }) => reverses ?? []))], 100))
    for (const line of (await allOf(ctx, `${bill}_line` as 'erp_purchase_bill_line', { [field]: { $in: some } } as never, [field, ...LINE] as never)) as Row[]) reversed.set(`${line[field]} ${line.line_number}`, line);
  const credited = await rowsById(ctx, `${bill}_line`, others.filter((line) => !bills.get(line[field])!.reverses).map(({ credited_line }) => credited_line), [field, ...LINE]);
  const originals = new Map(others.flatMap((line) => {
    const { reverses } = bills.get(line[field])!;
    const original = reverses ? reversed.get(`${reverses} ${line.line_number}`) : credited.get(line.credited_line);
    return original ? [[line.id as string, original] as const] : [];
  }));
  if (!originals.size) return of;
  const exported = await exportedAccounts(ctx, made, accounts, side, [...originals.values()]);
  for (const [id, original] of originals) if (exported.has(original.id)) of.set(id, exported.get(original.id)!);
  return of;
};

/** The accounts of those of these lines that are in an export, by their ids. One that is in this export and in no file of it yet has the account that it gets there. */
export const exportedAccounts = async (ctx: Ctx, made: Export, accounts: AccountsOf, side: Side, lines: Row[]): Promise<Map<string, string | null>> => {
  const { bill } = SIDES[side];
  const field = bill.slice('erp_'.length);
  const bills = await rowsById(ctx, bill, lines.map((line) => line[field]), ['bill_number', 'accounting_export']);
  const inExports = [...bills.values()].filter(({ accounting_export }) => accounting_export);
  const rows = await rowsOfSheet(ctx, side === 'sales' ? 'sales_bill_lines' : 'purchase_bill_lines', inExports.map(({ accounting_export, bill_number }) => ({ accounting_export, number: bill_number })));
  const found = new Map<string, string | null>();
  const waiting: Row[] = [];
  for (const line of lines) {
    const { accounting_export, bill_number } = bills.get(line[field])!;
    if (!accounting_export) continue;
    const name = nameOf(accounting_export, bill_number, line.line_number);
    if (rows.has(name)) found.set(line.id, rows.get(name)!);
    else waiting.push(line);
  }
  if (waiting.length) for (const [id, account] of await accountsOfLines(ctx, made, accounts, side, waiting)) found.set(id, account);
  return found;
};
