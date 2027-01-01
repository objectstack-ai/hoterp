import type { AppFieldName, AppObjectName, AppRecord, AppWhere } from '@objectstack/spec/data';
import { rowsOf, type Ctx } from './context.js';

/** For a job: every row that the condition selects, a thousand at a time. A row that stops meeting the condition meanwhile does not move the others. */
export const inPages = async <O extends AppObjectName>(
  ctx: Ctx, object: O, where: AppWhere<O>, fields: AppFieldName<O>[], each: (rows: AppRecord<O>[]) => Promise<unknown>,
) => {
  for (let last = ''; ;) {
    const rows = await rowsOf(ctx, object).find({ where: { ...where, id: { $gt: last } }, fields: ['id', ...fields], orderBy: [{ field: 'id', order: 'asc' }], limit: 1000 });
    if (!rows.length) return;
    last = rows[rows.length - 1].id;
    await each(rows);
  }
};

/** For a write: every row that the condition selects. */
export const many = <W extends object>(where: W) => ({ multi: true as const, where });

/** In an order of its own, so that several servers share the rows instead of waiting for each other at every one. */
export const mixed = <T>(rows: T[]) => {
  for (let i = rows.length - 1; i > 0; i--) {
    const other = Math.floor(Math.random() * (i + 1));
    [rows[i], rows[other]] = [rows[other], rows[i]];
  }
  return rows;
};
