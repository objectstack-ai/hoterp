import { expect, it } from 'vitest';
import { countingActs } from '../counts/acts';
import { costActs, costs } from '../costs/story-acts';
import { tellMakingStories } from '../making/issues/storyteller';
import { tellStories, type Costs, type Stage } from '../movements/storyteller';
import type { Model } from '../oracle/model';
import { addDays } from '../oracle/money-data';
import { brokenSummary, summaryPagesOf, type SummaryPages } from '../oracle/summary-holds';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs, trade } from '../orders/storyteller';
import { reverse } from '../reverse/reversing';
import { summaries, type Period } from './summary-room';

type Row = Record<string, any>;
const QUANTITIES = { atStart: 'at_start', bought: 'bought', made: 'made', otherIn: 'other_in', sold: 'sold', usedInMaking: 'used_in_making', otherOut: 'other_out', atEnd: 'at_end' };
const MOVED = { movedIn: 'moved_in', movedOut: 'moved_out' };
const FOUR = { atStart: 'at_start', in: 'in', out: 'out', atEnd: 'at_end' };
/** As the second calculation writes a number, up to the zeros at its end. */
const written = (value: unknown) => {
  const text = Number(value ?? 0).toFixed(5).replace(/\.?0+$/, '');
  return text === '-0' ? '0' : text;
};
const read = <Name extends string>(row: Row, fields: Record<Name, string>, prefix = '') =>
  Object.fromEntries(Object.entries<string>(fields).map(([name, field]) => [name, written(row[prefix + field])])) as Record<Name, string>;

/** The four pages of the app for a period, in the form of the second calculation. */
const pagesOf = async ({ room }: Stage, { from, through }: { from?: string; through: string }): Promise<SummaryPages> => {
  const { answered } = summaries(room);
  const period: Period = [from ?? null, through];
  const linesOf = async (page: 'summary' | 'warehouse' | 'batch' | 'cost') => {
    const { rows, drillRawRows, totals } = await answered(page, period, 'manager');
    // A line shows names; the second calculation goes by codes.
    const codes = (row: Row) => Object.fromEntries((['item', 'warehouse', 'batch'] as const).filter((name) => row[name]).map((name) => [name, room.codeOf(row[name])!]));
    return { lines: rows.map((row, i) => ({ row, codes: codes(drillRawRows[i]) as { item: string; warehouse: string; batch: string } })), totals };
  };
  const total = ({ lines, totals }: Awaited<ReturnType<typeof linesOf>>) => read(lines.length ? totals!.find(({ dimensions }) => !dimensions.length)!.rows[0] : {}, FOUR, 'value_');
  const [byItem, byWarehouse, byBatch, atCost] = [await linesOf('summary'), await linesOf('warehouse'), await linesOf('batch'), await linesOf('cost')];
  return {
    byItem: byItem.lines.map(({ row, codes: { item } }) => ({ item, ...read(row, QUANTITIES) })),
    byWarehouse: byWarehouse.lines.map(({ row, codes: { item, warehouse } }) => ({ item, warehouse, ...read(row, { ...QUANTITIES, ...MOVED }) })),
    byBatch: byBatch.lines.map(({ row, codes: { item, batch } }) => ({ item, batch, ...read(row, QUANTITIES) })),
    atCost: { lines: atCost.lines.map(({ row, codes: { item } }) => ({ item, quantity: read(row, FOUR, 'quantity_'), value: read(row, FOUR, 'value_') })), total: total(atCost) },
  };
};
const plain = (pages: SummaryPages): SummaryPages => JSON.parse(JSON.stringify(pages), (key, value) => (typeof value === 'string' && !['item', 'warehouse', 'batch'].includes(key) ? written(value) : value));

const met: Record<string, number> = {};
/** After every run of the costing job the pages are those of the second calculation, for a period in the middle and at each end. */
const summarized = (one: Costs): Costs => ({
  ...one,
  async valued(stage, model: Model) {
    await one.valued(stage, model);
    const ledger = model.ledger();
    const days = [...new Set(ledger.map(({ date }) => date))].sort();
    if (!days.length) return;
    const [last, middle, early] = [days.at(-1)!, days[Math.floor(days.length / 2)], days[Math.floor(days.length / 4)]];
    for (const period of [{ through: last }, { through: middle }, { from: middle, through: last }, { from: addDays(middle, 1), through: last }, { from: early, through: middle }, { from: last, through: last }]) {
      const [inApp, inModel] = [await pagesOf(stage, period), plain(summaryPagesOf(model, period))];
      expect(inApp, JSON.stringify(period)).toEqual(inModel);
      expect(brokenSummary(inApp, period, ledger, (item) => model.item(item).batches === true, model.costs.figures(period.from ?? null, period.through)), JSON.stringify(period)).toEqual([]);
      for (const line of inApp.byWarehouse) for (const [name, value] of Object.entries(line)) if (value !== '0') met[name] = (met[name] ?? 0) + 1;
      for (const { quantity, value } of inApp.atCost.lines)
        for (const [what, numbers] of Object.entries({ quantity, value })) for (const [name, number] of Object.entries(numbers)) if (number !== '0') met[`${what} ${name}`] = (met[`${what} ${name}`] ?? 0) + 1;
      if (inApp.byBatch.length) met.byBatch = (met.byBatch ?? 0) + 1;
    }
  },
});

const acts = { ...orderActs, ...goodsActs, ...returnActs, ...costActs };
tellStories('The stock summary in random stories agrees with the second calculation', {
  kinds: { count: true, reversal: true }, acts: { reverse, ...countingActs, ...acts }, trade: trade(), costs: summarized(costs()), seeds: [5, 16], length: 200,
});
tellMakingStories('The stock summary where work orders use goods agrees with the second calculation', {
  kinds: { count: true, reversal: true }, making: ['issues', 'material returns', 'reports'], acts, trade: trade(), costs: summarized(costs()), seeds: [2, 7], length: 200,
});
it('the stories have reached every column', () => {
  const all = [...Object.keys({ ...QUANTITIES, ...MOVED }), 'byBatch', ...Object.keys(FOUR).flatMap((name) => [`quantity ${name}`, `value ${name}`])];
  expect(all.filter((name) => (met[name] ?? 0) < 10), JSON.stringify(met)).toEqual([]);
});
