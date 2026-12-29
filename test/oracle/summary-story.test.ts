import { describe, expect, it } from 'vitest';
import { createModel, type Period } from './model';
import { addDays } from './money-data';
import { play, settle, story, world } from './story';
import { brokenSummary, summaryPagesOf, type SummaryPages } from './summary-holds';

const TODAY = '2026-12-23';
const SEEDS = Array.from({ length: 28 }, (_, i) => i + 1);

/** Plays a story in which goods are bought, sold, made, inspected and given a cost, and from seed 25 on converted too. */
const retell = (seed: number) => {
  const conversions = seed > 24;
  const options = { seed, today: TODAY, trade: true, money: true, costs: true, making: true, quality: true, conversions, length: 300 } as const;
  const places = world(TODAY, true, true, true, true);
  let moment = Date.parse(TODAY);
  const model = createModel({ now: () => moment, costs: true });
  settle(model, places);
  const moments: number[] = [];
  for (const step of story(options)) {
    moments.push((moment = step.do === 'next day' ? Date.parse(step.day) : moment + 60_000));
    play(model, step, moments, places);
  }
  return { model, today: new Date(moment).toISOString().slice(0, 10) };
};

describe('the stock summary after random stories', () => {
  const met: Record<string, number> = {};
  const meet = (what: string, isThere = true) => void (isThere && (met[what] = (met[what] ?? 0) + 1));
  /** Counts what the pages have shown, so that the stories are known to reach it. */
  const look = ({ byItem, byWarehouse, byBatch, atCost }: SummaryPages) => {
    for (const line of byItem) {
      for (const name of ['bought', 'made', 'otherIn', 'sold', 'usedInMaking', 'otherOut'] as const) {
        meet(name, line[name] !== '0');
        if (name !== 'made' && name !== 'otherIn') meet(`${name} below zero`, line[name].startsWith('-'));
      }
      meet('stock that did not move', line.atStart !== '0' && line.atStart === line.atEnd && [line.bought, line.sold, line.made, line.otherIn, line.usedInMaking, line.otherOut].every((one) => one === '0'));
    }
    meet('moved', byWarehouse.some(({ movedIn }) => movedIn !== '0'));
    meet('several batches', byBatch.length > 1);
    for (const { quantity, value } of atCost.lines) meet('value without a quantity', quantity.in === '0' && value.in !== '0');
  };

  it.each(SEEDS)('seed %i: every line adds up, and the four pages, the ledger and the month in figures say the same', (seed) => {
    const { model, today } = retell(seed);
    const ledger = model.ledger();
    const days = [...new Set(ledger.map(({ date }) => date))].sort();
    if (days.length === 0) return;
    const middle = days[Math.floor(days.length / 2)];
    const periods: (Period & { through: string })[] = [
      { through: today }, { through: middle }, { from: middle, through: today }, { from: addDays(middle, 1), through: today }, { from: days[Math.floor(days.length / 4)], through: middle }, { from: today, through: today },
    ];
    for (const period of periods) {
      const pages = summaryPagesOf(model, period);
      const month = model.costs.figures(period.from ?? null, period.through);
      expect(brokenSummary(pages, period, ledger, (item) => model.item(item).batches === true, month), JSON.stringify(period)).toEqual([]);
      look(pages);
    }
    // Rule 308: what the closings stored is what the page says of the same time now.
    for (const { from, through, start, end } of model.costs.closings()) {
      expect(model.summary.atCost({ from: from ?? undefined, through })!.total, `closed through ${through}`).toMatchObject({ atStart: start, atEnd: end });
      meet('closed');
    }
    // Two periods that follow each other are one: every column adds up.
    const [first, second, whole] = [{ through: middle }, { from: addDays(middle, 1), through: today }, { through: today }].map((period) => model.summary.atCost(period)!.total);
    expect(second.atStart).toBe(first.atEnd);
    expect(second.atEnd).toBe(whole.atEnd);
    for (const name of ['in', 'out'] as const) expect((Number(first[name]) + Number(second[name])).toFixed(2)).toBe(Number(whole[name]).toFixed(2));
  });
  it('they have reached what the pages can show', () => {
    const all = ['bought', 'made', 'otherIn', 'sold', 'usedInMaking', 'otherOut', 'bought below zero', 'sold below zero', 'usedInMaking below zero', 'stock that did not move', 'moved', 'several batches', 'value without a quantity', 'closed'];
    expect(all.filter((what) => (met[what] ?? 0) < 3), JSON.stringify(met)).toEqual([]);
  });

  it('a page that is wrong is found', () => {
    const { model, today } = retell(3);
    const period = { from: '2026-12-15', through: today };
    const wrong = (change: (pages: SummaryPages) => void) => {
      const pages = structuredClone(summaryPagesOf(model, period));
      change(pages);
      return brokenSummary(pages, period, model.ledger(), (item) => model.item(item).batches === true, model.costs.figures(period.from, period.through)).length;
    };
    expect(wrong(() => {})).toBe(0);
    expect(wrong(({ byItem }) => void (byItem[0].sold = '99999'))).toBeGreaterThan(0);
    expect(wrong(({ byWarehouse }) => void byWarehouse.pop())).toBeGreaterThan(0);
    expect(wrong(({ byItem }) => void byItem.reverse())).toBeGreaterThan(0);
    expect(wrong(({ atCost }) => void (atCost.total.in = '99999'))).toBeGreaterThan(0);
    expect(wrong(({ byItem, atCost }) => void byItem.push({ ...byItem[0], item: 'ZZZ', ...Object.fromEntries(Object.keys(atCost.total).map((name) => [name, '0'])) }))).toBeGreaterThan(0);
  });
});
