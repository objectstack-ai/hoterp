import type { TestDatabase } from './database';

/** Where on-hand and its ledger are kept. */
export interface StockTables {
  balance: { object: string; quantity: string };
  ledger: { object: string; quantity: string };
  /** The fields that say whose stock it is, as [balance field, ledger field]: item, warehouse and batch for instance. */
  keys: [balance: string, ledger: string][];
}

/**
 * The stock whose on-hand is not the sum of its ledger, or is split over several balance rows: an empty list when all is well.
 * Two first receipts at once can leave two rows for one key, and every later issue then sees part of the stock although the sum
 * is right. An empty quantity on either side is reported too. Reads the database and not the app, so a mistake in the app cannot hide itself, and adds up decimals exactly. A key
 * without a balance row counts as nothing on hand.
 */
export const ledgerDifferences = (database: TestDatabase, { balance, ledger, keys }: StockTables) => {
  const columns = keys.map((_, i) => `key${i + 1}`).join(', ');
  const side = (fields: string[]) => fields.map((field, i) => `"${field}"::text as key${i + 1}`).join(', ');
  return database.query<{ on_hand: string | null; ledger: string | null; balance_rows: number; [key: `key${number}`]: string }>(`
    select ${columns}, trim_scale(sum(on_hand)) as on_hand, trim_scale(sum(ledger)) as ledger, sum(balance_row)::int as balance_rows
    from (
      select ${side(keys.map(([field]) => field))}, "${balance.quantity}"::numeric as on_hand, 0 as ledger, 1 as balance_row from "${balance.object}"
      union all
      select ${side(keys.map(([, field]) => field))}, 0, "${ledger.quantity}"::numeric, 0 from "${ledger.object}"
    ) both_sides
    group by ${columns}
    having sum(on_hand) <> sum(ledger) or sum(balance_row) > 1 or bool_or(on_hand is null or ledger is null)
    order by ${columns}`);
};
