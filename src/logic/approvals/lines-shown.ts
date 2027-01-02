import { rowsOf, type Ctx } from '../context.js';
import type { Shown } from './approve.js';

/** What the window of *Submit* and of *Post* has named, where there is no price: src/posting/approvals.ts. */
export interface ShownLines {
  line_count?: unknown;
  updated_at?: unknown;
}
export const shownLines = (input: ShownLines = {}): Shown => ({ field: 'line_count', value: input.line_count, last_changed: input.updated_at });
/** The platform counts the lines of a document from the first that comes or goes after the update that brought *Number of Lines*. A draft from before gets it here. */
export const showsLines = (ctx: Ctx, object: string, id: string, value: number) => ({
  value, keep: (updated_at: unknown) => rowsOf(ctx, object).update({ line_count: value }, { multi: true, where: { id, status: 'draft', updated_at } }),
});
