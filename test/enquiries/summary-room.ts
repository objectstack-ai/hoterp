import assert from 'node:assert/strict';
import { StockSummary, StockSummaryAtCost, StockSummaryByBatch, StockSummaryByWarehouse } from '../../src/reports/stock-summary.report';
import type { Role } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import type { Stockroom } from '../movements/stockroom';

export const PAGES = { summary: StockSummary, warehouse: StockSummaryByWarehouse, batch: StockSummaryByBatch, cost: StockSummaryAtCost };
type PageName = keyof typeof PAGES;
type Row = Record<string, any>;
/** First and last day. The first is null when a person leaves it empty. */
export type Period = [string | null, string];
export const NOVEMBER: Period = ['2026-11-01', '2026-11-30'];
export const DECEMBER: Period = ['2026-12-01', '2026-12-31'];

const EPSILON = 1e-6;
const round = (value: number) => Math.round(value * 1e5) / 1e5;
/** What a page is made of, by whether it adds or takes away. */
const SIGNS: Record<string, number> = { bought: 1, made: 1, other_in: 1, sold: -1, used_in_making: -1, other_out: -1, moved_in: 1, moved_out: -1, quantity_in: 1, value_in: 1, quantity_out: -1, value_out: -1 };

/** The four pages of part 7A of docs/stages/07/design.md, asked as the screen asks for them. */
export const summaries = (room: Pick<Stockroom, 'call' | 'codeOf'>) => {
  const ask = (page: PageName, [from, through]: Period, by: Role | User, narrowed?: Row) => {
    const { dataset: datasetName, type, rows, values: measures, order, runtimeFilter, dateRange, hideZeroRows } = PAGES[page];
    const { hideSubtotals = false } = PAGES[page] as { hideSubtotals?: boolean };
    const filters = [runtimeFilter, narrowed].filter(Boolean);
    return room.call(by, 'POST', '/analytics/dataset/query', {
      datasetName,
      selection: {
        dimensions: rows, measures, order: Object.fromEntries(order!.map(({ by: name, direction }) => [name, direction])), ...(hideZeroRows ? { hideZeroRowsBy: rows } : {}),
        // With one end the screen filters by that end alone.
        ...(from ? { timeDimensions: [{ dimension: dateRange!.dimension, dateRange: [from, through] }] } : {}),
        ...(filters.length || !from ? { runtimeFilter: { $and: [...filters, ...(from ? [] : [{ [dateRange!.dimension!]: { $lte: through } }])] } } : {}),
        // Beside the total the screen asks for a subtotal of each level of the lines, unless the report leaves them out.
        ...(type === 'summary' ? { totals: { groupings: [...(hideSubtotals ? [] : rows!.slice(1)).map((_, level) => rows!.slice(0, level + 1)), []] } } : {}),
      },
    });
  };
  const answered = async (page: PageName, period: Period, by: Role | User, narrowed?: Row) => {
    const answer = await ask(page, period, by, narrowed);
    assert.ok(answer.ok, `${page}: ${answer.status} ${answer.message}`);
    const { values } = PAGES[page];
    for (const line of answer.data.rows as Row[]) {
      // Rule 301, on every line of every page that a test looks at.
      for (const [start, end, kinds] of page === 'cost'
        ? [['quantity_at_start', 'quantity_at_end', ['quantity_in', 'quantity_out']], ['value_at_start', 'value_at_end', ['value_in', 'value_out']]] as const
        : [['at_start', 'at_end', values!.slice(1, -1)]] as const) {
        const sum = kinds.reduce((total, kind) => total + SIGNS[kind] * Number(line[kind] ?? 0), Number(line[start] ?? 0));
        assert.ok(Math.abs(sum - Number(line[end] ?? 0)) < EPSILON, `${start} and what came and went is ${sum}: ${JSON.stringify(line)}`);
      }
    }
    return answer.data as { rows: Row[]; totals?: { dimensions: string[]; rows: Row[]; notAdded?: Row }[]; object: string } & Row;
  };
  const numbers = (page: PageName, row: Row) => Object.fromEntries(PAGES[page].values!.filter((name) => Number(row[name] ?? 0)).map((name) => [name, round(Number(row[name]))]));
  return {
    ask, answered,
    /** The lines of a page: what is not 0, by item code, and by warehouse or batch where the page has one. */
    async lines(page: PageName, period: Period, by: Role | User = 'manager', narrowed?: Row) {
      const { rows } = await answered(page, period, by, narrowed);
      return Object.fromEntries(rows.map((row) => [[row.item_code, row.warehouse, row.batch].filter(Boolean).join(' '), numbers(page, row)]));
    },
    async totals(period: Period, by: Role | User = 'manager') {
      const { rows, notAdded } = (await answered('cost', period, by)).totals!.find(({ dimensions }) => !dimensions.length)!;
      return { ...numbers('cost', rows[0]), notAdded };
    },
    /** Adds up the ledger rows that a click on each number of a page lists, and compares. Answers how many numbers there were. */
    async open(page: PageName, period: Period, by: Role | User = 'manager') {
      const { rows, object, drillRawRows, drillScopes, drillRanges, balanceDrillRanges, dimensionFields } = await answered(page, period, by);
      const { values, runtimeFilter } = PAGES[page];
      let opened = 0;
      for (const [index, line] of rows.entries())
        for (const measure of values!) {
          const scope = drillScopes?.[measure];
          assert.ok(scope, `${measure} opens nothing`);
          const bucket: Row[] = Object.entries(dimensionFields as Record<string, string>)
            .filter(([name, field]) => name in drillRawRows[index] && !field.includes('.')) // an item code goes with its item
            .map(([name, field]) => ({ [field]: drillRawRows[index][name] }));
          const balance = balanceDrillRanges?.[index]?.[measure];
          const ranges = Object.values({ ...drillRanges?.[index], ...balance } as Record<string, Row>).filter(Boolean);
          const days = ranges.map(({ field, ...bounds }: Row) => ({ [String(field)]: Object.fromEntries(Object.entries(bounds).filter(([, value]) => value != null).map(([bound, value]) => [`$${bound}`, value])) }));
          const list = await room.call(by, 'POST', `/data/${object}/query`, { where: { $and: [...bucket, ...days, scope, ...(runtimeFilter ? [runtimeFilter as Row] : [])].filter((part) => Object.keys(part).length) }, limit: 500 });
          assert.ok(list.ok, `${measure}: ${list.status} ${list.message}`);
          const field = measure.startsWith('value') ? 'amount' : 'quantity';
          const sum = (list.data.records as Row[]).reduce((total, row) => total + Number(row[field]), 0) * (SIGNS[measure] ?? 1);
          assert.ok(Math.abs(sum - Number(line[measure] ?? 0)) < EPSILON, `${measure} is ${line[measure]} and opens rows of ${sum}`);
          opened++;
        }
      return opened;
    },
  };
};
