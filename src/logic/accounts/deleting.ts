import { rowsOf, type Ctx } from '../context.js';
import type { Export, Step } from './collecting.js';
import { INVOICES } from './sheet-names.js';

/** Deletes the files of an export that files.ts and journal.ts wrote. Answers false when the time is over before all are gone. */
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
