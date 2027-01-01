/** Random exchange rates, cost entries, runs of the costing job, closings of the accounts and exports: the part of `story.ts` that stage 3C adds. */
import type { AddedCost, Answer, Day, ExchangeRate, Model, SetCost } from './model';
import type { MoneyStep } from './money-story';
import type { PermissionSet } from './roles';
import { isTransfer } from './stock';

export type CostWho = 'clerk' | 'manager' | 'accounts' | 'accounts manager';
/** That of a conversion is told by `converting-story.ts`. */
type OnReceipts = Omit<AddedCost, 'conversion'> & Required<Pick<AddedCost, 'spread' | 'lines'>>;
export type CostStep =
  | { do: 'save exchange rate'; rate: ExchangeRate; by: CostWho }
  | { do: 'cost entry'; entry: (OnReceipts | SetCost) & { date: Day }; by: CostWho }
  | { do: 'reverse cost entry'; entry: string; date: Day; by: CostWho }
  /** One run of the costing job, over all items. Also the app is to run it here: a closing looks at when it last did. */
  | { do: 'value' }
  /** An export of everything through today, documents and matches too, and Take Back of the newest one, whoever made it. */
  | { do: 'export'; as: string; by: CostWho }
  | { do: 'take back export'; by: CostWho };
export const COST_STEPS = new Set<string>([
  'save exchange rate', 'cost entry', 'reverse cost entry', 'value', 'export', 'take back export',
] satisfies CostStep['do'][]);

export function playCosts(model: Model, step: CostStep): Answer {
  const by: PermissionSet[] = 'by' in step ? [step.by] : [];
  switch (step.do) {
    case 'save exchange rate': return model.money.saveExchangeRate(step.rate, by);
    case 'cost entry': return model.costs.post(step.entry, by);
    case 'reverse cost entry': return model.costs.reverse(step.entry, { date: step.date, by });
    case 'value':
      model.costs.run();
      return { ok: true };
    case 'export': {
      const made = model.costs.export(by, undefined, step.as);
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
  tell: (step: CostStep | Extract<MoneyStep, { do: 'close accounts' }>) => Answer;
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
    return date > model.accountsClosedThrough() || slip(0.3) ? date : today();
  };
  const linesOf = (some: { document: string; line: number }[], most: number) => {
    const left = some.map(({ document, line }) => ({ document, line }));
    return Array.from({ length: Math.min(left.length, between(1, most)) }, () => left.splice(between(0, left.length - 1), 1)[0]);
  };
  /** What was made has no cost before part 4C, and none can be set for it. Of material that is back a cost is not asked either. */
  const isOfMaking = ({ document }: { document: string }) => model.making.reports().includes(document) || model.making.issues().includes(document);
  /** What came in, reversed or not. Mostly not what no cost can be given to. */
  const cameIn = () => model.ledger().filter((row) => Number(row.quantity) > 0 && !isTransfer(row) && (!isOfMaking(row) || slip(0.05)) && (row.reverses === null || slip(0.02))
    && (!row.document.startsWith('D') || model.document(row.document).kind !== 'return' || slip(0.1)));

  const tellSetCost = () => {
    const missing = model.costs.missing().filter((row) => !isOfMaking(row));
    const rows = missing.length > 0 && chance(0.6) ? missing : cameIn();
    if (rows.length === 0) return;
    const cost = () => (slip(0.03) ? '-1' : decimal(between(0, chance(0.5) ? 1_000 : 99_999_999), 5));
    // Posted late: all of its goods went back since.
    const emptied = model.costs.emptied().filter(({ from }) => from > model.accountsClosedThrough());
    if (on('dates in the past') && emptied.length > 0 && chance(0.8)) {
      const { document, line, from, to } = pick(emptied);
      const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
      const date = addDays(from, between(0, slip(0.1) ? days + 1 : days));
      tell({ do: 'cost entry', by: 'accounts manager', entry: { id: newId('E'), kind: 'set cost', date, lines: [{ document, line, cost: cost() }] } });
      return;
    }
    tell({
      do: 'cost entry', by: slip(0.05) ? 'accounts' : pick(['manager', 'accounts manager']),
      entry: { id: newId('E'), kind: 'set cost', date: someDate(), lines: linesOf(rows, 3).map((line) => ({ ...line, cost: cost() })) },
    });
  };
  const tellAddedCost = () => {
    const rows = cameIn().filter(({ document }) => !document.startsWith('C') || slip(0.05));
    if (rows.length === 0) return;
    const lines = linesOf(rows, 4);
    // Freight on a supplier's bill, now and then a line that is used already.
    const fromBills = model.money.bills().map((id) => model.money.showBill(id)).filter(({ side, kind, status }) => side === 'purchase' && kind === 'bill' && status === 'posted')
      .flatMap(({ id, lines: billed }) => billed.filter(({ category, amount }) => category !== null && !amount!.startsWith('-')).map(({ line }) => ({ bill: id, line })))
      .filter(({ bill, line }) => !model.costs.isUsed(bill, line) || slip(0.2));
    const fromBill = fromBills.length > 0 && chance(0.7) ? pick(fromBills) : undefined;
    tell({
      do: 'cost entry', by: slip(0.05) ? 'manager' : pick(['accounts', 'accounts manager']),
      entry: {
        id: newId('E'), kind: 'added cost', date: someDate(), spread: pick(['by value', 'by quantity']),
        ...(fromBill ? { bill: fromBill } : { amount: slip(0.03) ? '0' : decimal(between(1, 50_000), 2) }),
        lines: slip(0.06) ? [...lines, lines[0]] : lines,
      },
    });
  };
  const tellReversal = () => {
    const wanted = model.costs.entries().filter(({ reversedOn }) => reversedOn === null || slip(0.25));
    if (wanted.length === 0) return;
    const { id, date } = pick(wanted);
    const isDone = tell({ do: 'reverse cost entry', entry: id, date: slip(0.12) ? addDays(date, -1) : chance(0.3) ? date : today(), by: slip(0.05) ? 'accounts' : 'accounts manager' }).ok;
    // Pressed twice.
    if (isDone && slip(0.15)) tell({ do: 'reverse cost entry', entry: id, date: today(), by: 'accounts manager' });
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
    else tell({ do: 'export', as: newId('X'), by: slip(0.05) ? 'manager' : 'accounts' });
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
