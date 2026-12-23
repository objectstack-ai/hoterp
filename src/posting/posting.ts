import type { RefusalCode } from './refusals.js';

/**
 * The one posting routine. Only it writes `erp_stock_balance` and `erp_stock_ledger`.
 *
 * A body runs in a sandbox and cannot import, so the routine is a source text. `postingBody(source)` puts it in front of the
 * source of an action when the app is built, and that source calls its two functions. ⛔ Never copy it by hand.
 *
 * ```ts
 * body: postingBody(`
 *   const { rows } = …;                          // what the document would change, to know the balance rows
 *   await createMissingBalances(rows);           // before the transaction
 *   await ctx.api.transaction(async () => {
 *     …                                          // 1. status, on condition of the old one; 2. read the document again, check it
 *     await postRows({ date, rows, check });     // 3. balances, 4. late checks and yours, 5. posting time and ledger rows
 *   }, { require: true });
 * `),
 * ```
 *
 * The types below describe what the two functions take. The order of the writes is in docs/stages/01/design.md.
 */
export interface PostingRoutine {
  /** Creates the balance rows that do not exist yet, at zero. Runs before the transaction: inside it, two first receipts collide. */
  createMissingBalances(rows: Pick<PostingRow, 'item' | 'warehouse' | 'batch'>[]): Promise<void>;
  /**
   * Runs inside the caller's transaction and throws a refusal, which rolls everything back. Rules 6, 7, 13 and 14 are checked here.
   * A refusal for missing stock names every balance that is short, not the first: all of them are looked at before it is thrown.
   */
  postRows(posting: Posting): Promise<void>;
}

export interface Posting {
  /** The date of the document, YYYY-MM-DD. */
  date: string;
  /** One for each ledger row, in the order they are to be written. */
  rows: PostingRow[];
  /**
   * What only this kind of document checks and what has to see the ledger as nobody can change it any more, such as rules 20 and
   * 22 for a count. Runs after the balances are written and before the ledger rows are. Throws to refuse.
   */
  check?: (balances: PostedBalance[]) => Promise<void>;
  /**
   * What this kind of document says when stock is missing: a count throws COUNT_AGAIN with its lines (rule 23). Gets every shortage,
   * those of rules 6 and 7, or else those of rule 14. Without it, NOT_ENOUGH_STOCK or NOT_ENOUGH_STOCK_THEN is thrown.
   */
  refuseShortages?: (shortages: Shortage[]) => Promise<never>;
}

/** One balance that this posting would leave below zero. */
export interface Shortage {
  item: string;
  warehouse: string;
  batch: string | null;
  /** What the document takes out in all, and what is on hand. */
  asked: number;
  on_hand: number;
  /** Rule 14 only: the first day that would end below zero, and with what. */
  day?: { date: string; ending: number };
}

export interface PostingRow {
  item: string;
  warehouse: string;
  /** Null for an item that is not kept in batches. */
  batch: string | null;
  /** In the base unit and in the item's decimals: above zero comes in, below zero goes out. Never zero. */
  quantity: number;
  /** One of the ledger's reasons. */
  reason: string;
  source: {
    object: string;
    record: string;
    line: string;
    line_number: number;
    document_number: string;
  };
  /** The ledger row this one reverses. */
  reverses?: string | null;
}

/** One balance row that `postRows` has written. */
export interface PostedBalance {
  item: string;
  warehouse: string;
  batch: string | null;
  /** What was on hand before this posting, and after it. */
  before: number;
  after: number;
}

/** What the routine itself may refuse with: every action that posts declares these. */
export const POSTING_REFUSALS = ['NOT_ENOUGH_STOCK', 'NOT_ENOUGH_STOCK_THEN', 'PERIOD_CLOSED', 'STOCK_BUSY'] satisfies RefusalCode[];

const POSTING_ROUTINE = `
const createMissingBalances = async (rows) => {
  throw { code: 'NOT_BUILT_YET' };
};
const postRows = async ({ date, rows, check, refuseShortages }) => {
  throw { code: 'NOT_BUILT_YET' };
};
`;

/** The body of an action that posts: the routine, then the action's own source. */
export const postingBody = (source: string) => ({
  language: 'js' as const,
  source: `${POSTING_ROUTINE}${source}`,
  capabilities: ['api.read' as const, 'api.write' as const, 'api.transaction' as const],
  // The platform's ceiling. The default of 5 seconds is too short for 500 lines.
  timeoutMs: 30_000,
});
