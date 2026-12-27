import { rowsOf, type Ctx } from '../context.js';
import { inChunks } from '../records.js';
import type { AccountsOf } from './account-names.js';
import { ofCompany, type Export, type Step } from './collecting.js';
import { EXPORT_SHEETS } from './sheet-names.js';
import { invoicesFrom, sheetsOf, type Piece } from './sheets.js';

/** The platform hands out 50,000 rows at once, and one piece of a sheet may bring 5,000 more than this. */
const MOST_ROWS = 20_000;
const INVOICES = 'quickbooks_invoices';

/**
 * Writes the files of an export: rules 91 and 92 of docs/stages/03/design.md. A long spreadsheet comes in parts, each written in a transaction of its own that says where the next one begins. So whoever goes on after a
 * stop writes no part a second time. A spreadsheet without a row makes no file. Answers false when the time is over before all are written.
 */
export const writeFiles = async (ctx: Ctx, made: Export, accounts: AccountsOf, step: Step, isTime: () => boolean): Promise<boolean> => {
  const sheets = sheetsOf(ctx, made, accounts);
  const Files = ctx.api.object('erp_export_file');
  for (const [index, { value: sheet }] of EXPORT_SHEETS.entries()) {
    if (sheet === 'cost_journal') continue; // journal.ts
    const { columns, read } = sheet === INVOICES ? { columns: INVOICE_COLUMNS, read: (position: number) => invoicesFrom(ctx, made, position) } : sheets[sheet];
    for (let isDone = false; !isDone;) {
      if (!isTime()) return false;
      const goesOn = await step(async () => {
        const [last] = await Files.find({ where: { accounting_export: made.id, sheet }, orderBy: [{ field: 'part', order: 'desc' }], limit: 1 });
        if (last && last.next === null) {
          isDone = true;
          return;
        }
        const part = (last?.part ?? 0) + 1;
        let file: string | undefined;
        let count = 0;
        let piece: Piece = { rows: [], next: last?.next ?? 0 };
        // A file of invoices is one piece.
        while (piece.next !== null && (sheet === INVOICES ? !count : count < MOST_ROWS)) {
          piece = await read(piece.next);
          if (!piece.rows.length) continue;
          file ??= (await Files.insert({ ...ofCompany(made), accounting_export: made.id, sheet, part, rows: 0, position: index * 10_000 + part, columns: columns.join(',') })).id;
          for (const some of inChunks(piece.rows, 500)) {
            const rows = some.map((row) => ({
              ...ofCompany(made), export_file: file, row_number: ++count,
              ...(sheet === INVOICES ? { ...row, accounting_export: made.id, file_number: part } : Object.fromEntries(columns.map((column) => [column, row[column] ?? null]))),
            }));
            await rowsOf(ctx, sheet === INVOICES ? 'erp_export_invoice_row' : 'erp_export_row').insert(rows);
          }
        }
        if (file) await Files.update({ id: file, rows: count, next: piece.next });
        // Nothing more came. The part before it said that something might.
        else if (last) await Files.update({ id: last.id, next: null });
        isDone = piece.next === null;
      });
      if (!goesOn) return false;
    }
  }
  return true;
};
/** In the order of the maker's example. */
const INVOICE_COLUMNS = ['invoice_no', 'customer', 'invoice_date', 'due_date', 'terms', 'memo', 'item', 'item_description', 'item_quantity', 'item_rate', 'item_amount', 'item_tax_code', 'currency'];

/** Deletes them again. Answers false when the time is over before all are gone. */
export const deleteFiles = async (ctx: Ctx, made: Export, step: Step, isTime: () => boolean): Promise<boolean> => {
  const Files = ctx.api.object('erp_export_file');
  for (;;) {
    const [file] = await Files.find({ where: { accounting_export: made.id }, fields: ['id', 'sheet'], orderBy: [{ field: 'position', order: 'desc' }], limit: 1 });
    if (!file) return true;
    const { id, sheet } = file;
    const Rows = rowsOf(ctx, sheet === INVOICES ? 'erp_export_invoice_row' : 'erp_export_row');
    for (;;) {
      if (!isTime()) return false;
      let last = 0;
      const goesOn = await step(async () => {
        const [row] = await Rows.find({ where: { export_file: id }, fields: ['id', 'row_number'], orderBy: [{ field: 'row_number', order: 'desc' }], limit: 1 });
        last = Number(row?.row_number ?? 0);
        if (last) await Rows.delete({ multi: true, where: { export_file: id, row_number: { $gt: last - 500 } } });
        else await Files.delete({ where: { id } });
      });
      if (!goesOn) return false;
      if (!last) break;
    }
  }
};
