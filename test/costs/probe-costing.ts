import { counted, divided, fromCoins, fromCounted, inCoins, sum } from '../../src/logic/amounts';
import type { ValueItem } from '../../src/logic/costs/average';
import { workOutCostsWith } from '../../src/logic/costs/costing';
import { inParts, rowsBy } from '../../src/logic/costs/reading';
import { dayText } from '../../src/logic/days';
import type { JobContext } from '@objectstack/spec/system';

/**
 * A calculation in place of the average, which card 12 of stage 3 writes: what went out costs the average of all that ever came in. ⛔ It is no rule of the design, and no example is tested with it. It reads
 * and writes what the real one does, a row for each movement that costs something else than before, so it shows what the frame of the job is for: nobody values an item beside another, and nothing is left by half.
 */
const value: ValueItem = async (ctx, { item, from }) => {
  const cost = (await ctx.api.object('erp_item_cost').findOne({ where: { item } }))!;
  const ledger = await rowsBy(ctx, 'erp_stock_ledger', 'item', [item], ['quantity', 'ledger_date', 'source_object', 'source_record', 'source_line', 'source_line_number', 'source_document_number', 'posted_at']);
  const written = await rowsBy(ctx, 'erp_value_ledger', 'item', [item], ['stock_ledger', 'kind', 'amount']);
  const paid = sum(written.filter(({ kind }) => kind === 'price').map(({ amount }) => inCoins(amount, 'USD')));
  const came = sum(ledger.map(({ quantity }) => counted(quantity)).filter((quantity) => quantity > 0n));
  const has = new Map<string, bigint>();
  for (const { kind, stock_ledger, amount } of written) if (kind === 'average') has.set(stock_ledger, (has.get(stock_ledger) ?? 0n) + inCoins(amount, 'USD'));
  const rows = ledger.filter(({ quantity }) => Number(quantity) < 0).flatMap((row) => {
    const amount = divided(paid * counted(row.quantity), came) - (has.get(row.id) ?? 0n);
    if (!amount) return [];
    const { id, quantity, source_object, source_record, source_line, source_line_number, source_document_number } = row;
    const day = dayText(row.ledger_date);
    return [{
      value_date: day, ledger_date: day, item, stock_ledger: id, quantity: has.has(id) ? 0 : Number(quantity), unit: cost.unit!, amount: fromCoins(amount, 'USD'), kind: 'average' as const, expected: false,
      source_object, source_record, source_line, source_line_number, source_document_number, posted_at: new Date().toISOString(),
    }];
  });
  for (const some of inParts(rows, 100)) await ctx.api.object('erp_value_ledger').insert(some);
  const left = paid + sum([...has.values()]) + sum(rows.map(({ amount }) => inCoins(amount, 'USD')));
  return {
    quantity: fromCounted(sum(ledger.map(({ quantity }) => counted(quantity)))), value: fromCoins(left, 'USD'), cost_missing: !paid,
    last_value: Number((from ?? '0').replaceAll('-', '')), // the day it was asked to begin with, for the test of that
  };
};

export const probeCosts = (ctx: JobContext) => workOutCostsWith(ctx, value);
