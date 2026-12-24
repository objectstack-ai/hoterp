/** Random exchange rates, cost entries, runs of the costing job, closings of the accounts and exports: the part of `story.ts` that stage 3C adds. */
import type { AddedCost, Answer, Day, ExchangeRate, Model, SetCost, TaxRate } from './model';
import type { PermissionSet } from './roles';
import type { Market } from './trade-story';

export type CostWho = 'clerk' | 'manager' | 'accounts' | 'accounts manager';
export type CostStep =
  | { do: 'save exchange rate'; rate: ExchangeRate; by: CostWho }
  | { do: 'cost entry'; entry: (AddedCost | SetCost) & { date: Day }; by: CostWho }
  | { do: 'reverse cost entry'; entry: string; date: Day; by: CostWho }
  /** One run of the costing job, over all items. Also the app is to run it here: a closing looks at when it last did. */
  | { do: 'value' }
  | { do: 'close accounts'; through: Day; by: CostWho }
  /** Only its cost journals are looked at. */
  | { do: 'export' | 'take back export'; by: CostWho };

export interface Rates { exchange: ExchangeRate[]; tax: TaxRate[] }

/** What a story with costs needs besides the market. The dinar begins after some of the days that a story goes back to. */
export const books = (today: Day, addDays: (day: Day, days: number) => Day, { customers, suppliers, ...market }: Market): { market: Market; rates: Rates } => ({
  market: { ...market, customers, suppliers: suppliers.map((supplier) => (supplier.code === 'SU2' ? { ...supplier, taxRate: 'DUTY' } : { ...supplier, taxRate: 'VAT' })) },
  rates: {
    exchange: [
      { currency: 'JPY', from: addDays(today, -40), buys: '157.31' },
      { currency: 'JPY', from: addDays(today, -5), buys: '149.8' },
      { currency: 'KWD', from: addDays(today, -7), buys: '0.30715' },
    ],
    tax: [{ code: 'VAT', percent: '19' }, { code: 'DUTY', percent: '7.125', isCost: true }],
  },
});

export function playCosts(model: Model, step: CostStep): Answer {
  const by: PermissionSet[] = 'by' in step ? [step.by] : [];
  switch (step.do) {
    case 'save exchange rate': return model.money.saveExchangeRate(step.rate, by);
    case 'cost entry': return model.costs.post(step.entry, by);
    case 'reverse cost entry': return model.costs.reverse(step.entry, { date: step.date, by });
    case 'value':
      model.costs.run();
      return { ok: true };
    case 'close accounts': return model.closeAccounts(step.through, by);
    case 'export': {
      const made = model.costs.export(by);
      return Array.isArray(made) ? { ok: true } : made;
    }
    case 'take back export': return model.costs.takeBackExport(by);
  }
}

/** Each with a switch. The costing job runs whatever is switched off. */
export const COST_KINDS = ['set costs', 'added costs', 'exchange rates', 'closed accounts', 'exports'] as const;
export type CostKind = (typeof COST_KINDS)[number];

/** What `story()` lends to the tellers below. */
export interface CostTools {
  model: Model;
  tell: (step: CostStep) => Answer;
  between: (from: number, to: number) => number;
  chance: (share: number) => boolean;
  pick: <T>(list: readonly T[]) => T;
  slip: (share: number) => boolean;
  on: (kind: 'reversal' | 'dates in the past') => boolean;
  does: (kind: CostKind) => boolean;
  newId: (letter: string) => string;
  today: () => Day;
  addDays: (day: Day, days: number) => Day;
  decimal: (whole: number, decimals: number) => string;
  stockClosedThrough: () => Day;
}

export function costTellers({ model, tell, between, chance, pick, slip, on, does, newId, today, addDays, decimal, stockClosedThrough }: CostTools): [weight: number, teller: () => void][] {
  /** The accounts may be open on days on which stock is closed. */
  const someDate = () => {
    if (!on('dates in the past') || chance(0.5)) return slip(0.03) ? addDays(today(), 1) : today();
    const date = addDays(today(), -between(1, 12));
    return date > model.costs.closedThrough() || slip(0.3) ? date : today();
  };
  const linesOf = (some: { document: string; line: number }[], most: number) => {
    const left = some.map(({ document, line }) => ({ document, line }));
    return Array.from({ length: Math.min(left.length, between(1, most)) }, () => left.splice(between(0, left.length - 1), 1)[0]);
  };
  /** What came in, reversed or not. Mostly not what no cost can be given to. */
  const cameIn = () => model.ledger().filter((row) => Number(row.quantity) > 0 && row.reason !== 'transfer' && (row.reverses === null || slip(0.02))
    && (!row.document.startsWith('D') || model.document(row.document).kind !== 'return' || slip(0.1)));

  const tellSetCost = () => {
    const missing = model.costs.missing();
    const rows = missing.length > 0 && chance(0.6) ? missing : cameIn();
    if (rows.length === 0) return;
    const cost = () => (slip(0.03) ? '-1' : decimal(between(0, chance(0.5) ? 1_000 : 99_999_999), 5));
    tell({
      do: 'cost entry', by: slip(0.05) ? 'accounts' : pick(['manager', 'accounts manager']),
      entry: { id: newId('E'), kind: 'set cost', date: someDate(), lines: linesOf(rows, 3).map((line) => ({ ...line, cost: cost() })) },
    });
  };
  const tellAddedCost = () => {
    const rows = cameIn().filter(({ document }) => !document.startsWith('C') || slip(0.05));
    if (rows.length === 0) return;
    const lines = linesOf(rows, 4);
    tell({
      do: 'cost entry', by: slip(0.05) ? 'manager' : pick(['accounts', 'accounts manager']),
      entry: {
        id: newId('E'), kind: 'added cost', date: someDate(), spread: pick(['by value', 'by quantity']), amount: slip(0.03) ? '0' : decimal(between(1, 50_000), 2),
        lines: slip(0.03) ? [...lines, lines[0]] : lines,
      },
    });
  };
  const tellReversal = () => {
    const wanted = model.costs.entries().filter(({ reversedOn }) => reversedOn === null || slip(0.1));
    if (wanted.length === 0) return;
    const { id, date } = pick(wanted);
    tell({ do: 'reverse cost entry', entry: id, date: slip(0.05) ? addDays(date, -1) : chance(0.3) ? date : today(), by: slip(0.05) ? 'accounts' : 'accounts manager' });
  };
  const tellRate = () => {
    const currency = pick(['JPY', 'KWD']);
    const from = addDays(today(), between(-1, 1));
    tell({ do: 'save exchange rate', rate: { currency, from, buys: currency === 'JPY' ? decimal(between(13_000, 17_000), 2) : decimal(between(29_000, 32_000), 5) }, by: 'accounts manager' });
  };
  const tellClosing = () => {
    if (!slip(0.2)) tell({ do: 'value' });
    // Now and then they are reopened by an earlier day.
    const through = addDays(stockClosedThrough() < addDays(today(), -100) ? today() : stockClosedThrough(), slip(0.1) ? 1 : -between(0, 3));
    tell({ do: 'close accounts', through, by: slip(0.05) ? 'accounts' : 'accounts manager' });
  };
  const tellExport = () => {
    if (chance(0.25)) tell({ do: 'take back export', by: slip(0.1) ? 'accounts' : 'accounts manager' });
    else tell({ do: 'export', by: slip(0.05) ? 'manager' : 'accounts' });
  };

  return [
    [3, () => void tell({ do: 'value' })],
    ...(does('set costs') ? [[4, tellSetCost]] satisfies [number, () => void][] : []),
    ...(does('added costs') ? [[5, tellAddedCost]] satisfies [number, () => void][] : []),
    ...(on('reversal') && (does('set costs') || does('added costs')) ? [[2, tellReversal]] satisfies [number, () => void][] : []),
    ...(does('exchange rates') ? [[1, tellRate]] satisfies [number, () => void][] : []),
    ...(does('closed accounts') ? [[3, tellClosing]] satisfies [number, () => void][] : []),
    ...(does('exports') ? [[2, tellExport]] satisfies [number, () => void][] : []),
  ];
}
