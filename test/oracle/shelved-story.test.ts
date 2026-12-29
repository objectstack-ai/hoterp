/** Rule 384: the random stories of the stages before, played side by side in a company without shelves and in one whose goods all lie on shelves. */
import { describe, expect, it } from 'vitest';
import { createModel, type Answer, type Model } from './model';
import { onShelves, withoutShelves } from './shelved';
import { dice, play, settle, story, world, type StoryOptions } from './story';

const TODAY = '2026-12-23';
const isCarried = (document: string) => document.startsWith('carried');

/** What is asked of a warehouse as a whole, with the rows of its shelves added up. */
const seen = (model: Model) => {
  const added = <T extends object>(rows: T[], numbers: (keyof T)[]) => {
    const sums = new Map<string, T>();
    for (const row of rows.map(withoutShelves)) {
      const key = JSON.stringify(Object.entries(row).filter(([name]) => !numbers.includes(name as keyof T)));
      const sum = sums.get(key);
      sums.set(key, sum ? { ...sum, ...Object.fromEntries(numbers.map((name) => [name, String(Number((Number(sum[name]) + Number(row[name])).toFixed(6)))])) } : row);
    }
    return [...sums.values()];
  };
  const { making, quality } = model;
  return withoutShelves({
    balances: added(model.inStock(), ['onHand', 'waiting', 'held', 'usable']),
    ledger: added(model.ledger().filter(({ reason }) => reason !== 'moved within').map(({ row: _, reverses, ...one }) => ({ ...one, reverses: reverses !== null })), ['quantity']),
    movements: model.movements().filter((id) => !isCarried(id)).map((id) => model.movement(id)),
    documents: model.documents().map(model.document),
    orders: model.orders().map((id) => model.order(id)),
    making: [making.orders().map(making.order), making.issues().map(making.issue), making.reports().map(making.reportOf)],
    quality: [quality.inspections(), quality.holds()].map((ids, at) => ids.map((id) => {
      const { ledgerRow: _, ...one } = { ledgerRow: null, ...(at === 0 ? quality.inspection(id) : quality.hold(id)) };
      return { ...one, ...('decisions' in one ? { decisions: one.decisions.map((decision) => ({ ...decision, ledgerRow: null })) } : {}) };
    })),
    levels: (model.checkLevels(), model.levels()),
    // Rule 304: what is moved within a warehouse is in none of its columns.
    summary: [model.summary.byWarehouse({ from: '2026-12-20' }), model.summary.byItem({ from: '2026-12-20' }), model.summary.byBatch({ from: '2026-12-20' })],
    worth: [...new Set(model.ledger().map(({ item }) => item))].sort().map((item) => [item, model.costs.onDay(item)]),
  });
};

/** The rows in which the two differ. */
const differences = (one: ReturnType<typeof seen>, other: ReturnType<typeof seen>) => (Object.keys(one) as (keyof typeof one)[]).flatMap((what) => {
  const [here, there] = [one, other].map((all) => (all[what] as unknown[]).flat().map((row) => JSON.stringify(row, (_key, value) => (
    // The order of the keys means nothing.
    value !== null && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value as object).sort(([a], [b]) => (a < b ? -1 : 1))) : value))));
  return JSON.stringify(here) === JSON.stringify(there) ? [] : [what, ...here.filter((row, at) => there[at] !== row).slice(0, 3), 'with shelves', ...there.filter((row, at) => here[at] !== row).slice(0, 3)];
});

type Told = { again?: { item: string; warehouse?: string; batch: string | null; count?: string }[] };
/** What is to be counted again, whatever its shelf. Goods that lie on shelves are also asked for by a count that is still a draft (rule 388): only they know those. */
const toCount = (model: Model, answer: Answer, isDraft: boolean) => [...new Set((withoutShelves(answer) as Told).again
  ?.filter(({ count }) => (count !== undefined && model.count(count).status === 'draft') === isDraft).map(({ item, warehouse, batch }) => JSON.stringify([item, warehouse, batch])))].sort();
const told = (answer: Answer) => ({ ...withoutShelves(answer), again: undefined });

const takenFromSeveral = (model: Model) => {
  const rows = model.ledger().filter(({ reason }) => reason === 'used in making').map(({ document, line }) => JSON.stringify([document, line]));
  return new Set(rows).size < rows.length;
};

type Options = Omit<StoryOptions, 'today'>;
const STAGES: Options[] = [
  { seed: 0 }, { seed: 0, trade: true }, { seed: 0, making: true }, { seed: 0, quality: true }, { seed: 0, trade: true, requests: true, making: true, workOrderReservations: true, quality: true },
  { seed: 0, trade: true, costs: true }, { seed: 0, trade: true, costs: true, conversions: true, making: true },
];
const SEEDS = Array.from({ length: 42 }, (_, i) => i + 1);

describe('stories in a company whose goods lie on shelves', () => {
  it.each(SEEDS.flatMap((seed) => [[seed, false], [seed, true]] as const))('seed %i, scattered over several: %s', (seed, scattered) => {
    const options = { ...STAGES[seed % STAGES.length], seed, length: scattered ? 80 : 160 };
    const steps = story({ today: TODAY, ...options });
    const places = world(TODAY, Boolean(options.trade), Boolean(options.making), Boolean(options.costs), Boolean(options.quality));
    let moment = Date.parse(TODAY);
    const two = [0, 1].map(() => {
      const model = createModel({ now: () => moment, costs: Boolean(options.costs), workOrderReservations: options.workOrderReservations });
      settle(model, places);
      return model;
    });
    const { shelved, gather, scatter } = onShelves(two[1], places.warehouses, places.items);
    const { between } = dice(seed);
    const roll = () => between(0, 100) / 100;
    const moments: number[] = [];
    let isSplit = false;
    for (const step of steps) {
      moment += 15_000;
      if (scattered && !['post report', 'report work'].includes(step.do)) gather();
      moment = step.do === 'next day' ? Date.parse(step.day) : moment + 15_000;
      moments.push(moment);
      const [answer, other] = [two[0], shelved].map((model) => play(model, step, moments, places));
      // A batch that was carried has a row in the ledger, as after any transfer, and keeps its day (rule 118): from here on the two may differ.
      if ('replacedExpiry' in answer && !('replacedExpiry' in other) && other.ok && two[1].ledger().some(({ reason, batch }) => reason === 'moved within' && batch !== null)) return;
      expect(told(other), JSON.stringify(step)).toEqual(told(answer));
      const asked = toCount(two[0], answer, false);
      const byDrafts = toCount(two[1], other, true).filter((goods) => !asked.includes(goods));
      expect([...toCount(two[1], other, false), ...toCount(two[1], other, true)].filter((goods, at, all) => all.indexOf(goods) === at && !byDrafts.includes(goods)).sort(), JSON.stringify(step)).toEqual(asked);
      moment += 15_000;
      if (scattered) scatter(roll);
      else gather();
      const found = [seen(two[0]), seen(two[1])] as const;
      // A report has a row for each shelf (rule 387), and each row is rounded to the cent for itself (rule 77): from then on values may differ by cents.
      isSplit ||= takenFromSeveral(two[1]);
      if (isSplit) for (const one of found) one.worth = [];
      expect(differences(...found), JSON.stringify(step)).toEqual([]);
      moment += 15_000;
    }
  });
});
