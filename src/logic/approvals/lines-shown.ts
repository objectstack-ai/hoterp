import type { Shown } from './approve.js';

/** What the window of *Submit* and of *Post* has named, where there is no price: src/posting/approvals.ts. */
export interface ShownLines {
  line_count?: unknown;
  updated_at?: unknown;
}
export const shownLines = (input: ShownLines = {}): Shown => ({ field: 'line_count', value: input.line_count, last_changed: input.updated_at });
